import math
import json
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import Request as URLRequest, urlopen
from urllib.error import URLError, HTTPError
from contextlib import asynccontextmanager
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Request, Query

from dijkstra import load_road_graph, find_shortest_route
from eta import calculate_eta
from random_forest_eta import RandomForest, MODEL_FILE
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import models
from app.database import Base, engine, get_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)

    # Load the Pune road graph.
    app.state.road_graph = load_road_graph()

    # Load the trained Random Forest ETA model.
    app.state.eta_model = RandomForest.load(MODEL_FILE)

    print("LIFEGRID Random Forest ETA model loaded successfully!")

    yield


app = FastAPI(
    title="LIFEGRID API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class GeocodeRequest(BaseModel):
    address: str = Field(min_length=3, max_length=255)


class EmergencyCreate(BaseModel):
    emergency_type: str = Field(min_length=2, max_length=100)
    pickup_address: str = Field(min_length=3, max_length=255)
    pickup_latitude: float = Field(ge=-90, le=90)
    pickup_longitude: float = Field(ge=-180, le=180)
    patient_name: Optional[str] = None
    patient_phone: Optional[str] = None
    
class NotificationStatusUpdate(BaseModel):
    status: Literal["Pending", "Acknowledged"]


class AmbulanceLocationUpdate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    emergency_id: Optional[int] = None


class ETAPredictionRequest(BaseModel):
    distance_km: float = Field(gt=0)
    traffic_level: int = Field(ge=1, le=3)
    time_of_day: int = Field(ge=0, le=23)
    weather: int = Field(ge=0, le=1)
    average_speed_kmh: float = Field(gt=0)


class HospitalCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    address: str = Field(min_length=3, max_length=255)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    facilities: List[str] = Field(default_factory=list)
    available_beds: int = Field(default=0, ge=0)
    phone: Optional[str] = None


@app.get("/")
def home():
    return {"message": "LIFEGRID API is running"}


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/geocode")
def geocode_pickup_address(details: GeocodeRequest, request: Request):
    """Convert a pickup address in Pune into coordinates using OSM Nominatim."""
    address = details.address.strip()
    if not address:
        raise HTTPException(status_code=422, detail="Enter a pickup address.")

    # Keep the search within Pune for this project prototype.
    query = f"{address}, Pune, Maharashtra, India"
    params = urlencode({
        "q": query,
        "format": "jsonv2",
        "limit": 1,
        "countrycodes": "in",
    })
    url = f"https://nominatim.openstreetmap.org/search?{params}"
    http_request = URLRequest(
        url,
        headers={"User-Agent": "LIFEGRID-Student-Prototype/1.0 (address geocoding)"},
    )

    try:
        with urlopen(http_request, timeout=12) as response:
            results = json.loads(response.read().decode("utf-8"))
    except (URLError, HTTPError, TimeoutError, json.JSONDecodeError) as error:
        raise HTTPException(
            status_code=503,
            detail="Address lookup is temporarily unavailable. Check your internet connection and try again.",
        ) from error

    if not results:
        raise HTTPException(
            status_code=404,
            detail="Could not find that address in Pune. Try adding the area or a nearby landmark.",
        )

    latitude = float(results[0]["lat"])
    longitude = float(results[0]["lon"])

    # Confirm that the geocoded point can be snapped to the local road network.
    try:
        snap_check = find_shortest_route(
            request.app.state.road_graph,
            latitude,
            longitude,
            latitude,
            longitude,
        )
    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=f"The address was found, but it is too far from a mapped Pune road. Try a nearby road or landmark. {error}",
        ) from error

    return {
        "address": address,
        "display_name": results[0].get("display_name", address),
        "latitude": latitude,
        "longitude": longitude,
        "message": "Pickup address located successfully.",
    }


@app.post("/api/emergencies", status_code=201)
def register_emergency(
    details: EmergencyCreate,
    db: Session = Depends(get_db),
):
    emergency = models.Emergency(
        emergency_type=details.emergency_type,
        pickup_address=details.pickup_address,
        pickup_latitude=details.pickup_latitude,
        pickup_longitude=details.pickup_longitude,
        patient_name=details.patient_name,
        patient_phone=details.patient_phone,
    )

    try:
        db.add(emergency)
        db.commit()
        db.refresh(emergency)
        return {
            "message": "Emergency registered",
            "emergency_id": emergency.id,
            "status": emergency.status,
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the emergency.",
        ) from error


@app.get("/api/emergencies")
def get_emergencies(db: Session = Depends(get_db)):
    emergencies = (
        db.query(models.Emergency)
        .order_by(models.Emergency.created_at.desc())
        .all()
    )

    return [
        {
            "id": emergency.id,
            "emergency_type": emergency.emergency_type,
            "pickup_address": emergency.pickup_address,
            "pickup_latitude": emergency.pickup_latitude,
            "pickup_longitude": emergency.pickup_longitude,
            "patient_name": emergency.patient_name,
            "patient_phone": emergency.patient_phone,
            "status": emergency.status,
            "created_at": emergency.created_at,
        }
        for emergency in emergencies
    ]


@app.post("/api/ambulances/{ambulance_id}/location", status_code=201)
def save_ambulance_location(
    ambulance_id: str,
    location: AmbulanceLocationUpdate,
    db: Session = Depends(get_db),
):
    record = models.AmbulanceLocation(
        ambulance_id=ambulance_id,
        emergency_id=location.emergency_id,
        latitude=location.latitude,
        longitude=location.longitude,
    )

    try:
        db.add(record)
        db.commit()
        db.refresh(record)
        return {
            "message": "Ambulance location saved",
            "ambulance_id": record.ambulance_id,
            "latitude": record.latitude,
            "longitude": record.longitude,
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the ambulance location.",
        ) from error


@app.get("/api/ambulances/{ambulance_id}/location")
def get_ambulance_location(
    ambulance_id: str,
    db: Session = Depends(get_db),
):
    location = (
        db.query(models.AmbulanceLocation)
        .filter(models.AmbulanceLocation.ambulance_id == ambulance_id)
        .order_by(models.AmbulanceLocation.recorded_at.desc())
        .first()
    )

    if location is None:
        raise HTTPException(
            status_code=404,
            detail="No location has been saved for this ambulance yet.",
        )

    return {
        "ambulance_id": location.ambulance_id,
        "latitude": location.latitude,
        "longitude": location.longitude,
        "recorded_at": location.recorded_at,
        "emergency_id": location.emergency_id,
    }


@app.get("/api/hospitals")
def get_hospitals(db: Session = Depends(get_db)):
    hospitals = (
        db.query(models.Hospital)
        .filter(models.Hospital.is_active.is_(True))
        .order_by(models.Hospital.name)
        .all()
    )

    return [
        {
            "id": hospital.id,
            "name": hospital.name,
            "address": hospital.address,
            "latitude": hospital.latitude,
            "longitude": hospital.longitude,
            "facilities": hospital.facilities or [],
            "available_beds": hospital.available_beds,
            "phone": hospital.phone,
        }
        for hospital in hospitals
    ]


@app.post("/api/hospitals", status_code=201)
def create_hospital(
    details: HospitalCreate,
    db: Session = Depends(get_db),
):
    hospital = models.Hospital(
        name=details.name,
        address=details.address,
        latitude=details.latitude,
        longitude=details.longitude,
        facilities=details.facilities,
        available_beds=details.available_beds,
        phone=details.phone,
    )

    try:
        db.add(hospital)
        db.commit()
        db.refresh(hospital)
        return {
            "message": "Hospital added",
            "hospital_id": hospital.id,
            "name": hospital.name,
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the hospital.",
        ) from error


@app.post(
    "/api/emergencies/{emergency_id}/notify/{hospital_id}",
    status_code=201,
)
def notify_hospital(
    emergency_id: int,
    hospital_id: int,
    db: Session = Depends(get_db),
):
    emergency = (
        db.query(models.Emergency)
        .filter(models.Emergency.id == emergency_id)
        .first()
    )
    if emergency is None:
        raise HTTPException(status_code=404, detail="Emergency not found.")

    hospital = (
        db.query(models.Hospital)
        .filter(models.Hospital.id == hospital_id)
        .first()
    )
    if hospital is None:
        raise HTTPException(status_code=404, detail="Hospital not found.")

    notification = models.HospitalNotification(
        emergency_id=emergency_id,
        hospital_id=hospital_id,
        message=(
            f"Incoming {emergency.emergency_type} emergency "
            f"at {emergency.pickup_address}"
        ),
    )

    try:
        db.add(notification)
        db.commit()
        db.refresh(notification)
        return {
            "message": "Hospital notification recorded",
            "notification_id": notification.id,
            "hospital_id": hospital_id,
            "status": notification.status,
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the notification.",
        ) from error


@app.get("/api/hospitals/{hospital_id}/notifications")
def get_hospital_notifications(
    hospital_id: int,
    db: Session = Depends(get_db),
):
    hospital = (
        db.query(models.Hospital)
        .filter(models.Hospital.id == hospital_id)
        .first()
    )
    if hospital is None:
        raise HTTPException(status_code=404, detail="Hospital not found.")

    notifications = (
        db.query(models.HospitalNotification)
        .filter(models.HospitalNotification.hospital_id == hospital_id)
        .order_by(models.HospitalNotification.created_at.desc())
        .all()
    )

    return [
        {
            "id": item.id,
            "emergency_id": item.emergency_id,
            "hospital_id": item.hospital_id,
            "message": item.message,
            "status": item.status,
            "created_at": item.created_at,
        }
        for item in notifications
    ]
@app.patch("/api/hospital-notifications/{notification_id}")
def update_hospital_notification(
    notification_id: int,
    details: NotificationStatusUpdate,
    db: Session = Depends(get_db),
):
    notification = (
        db.query(models.HospitalNotification)
        .filter(models.HospitalNotification.id == notification_id)
        .first()
    )

    if notification is None:
        raise HTTPException(
            status_code=404,
            detail="Hospital notification not found.",
        )

    notification.status = details.status

    try:
        db.commit()
        db.refresh(notification)
        return {
            "id": notification.id,
            "status": notification.status,
            "message": "Notification status updated.",
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not update the notification status.",
        ) from error

def distance_km(lat1, lon1, lat2, lon2):
    earth_radius_km = 6371

    lat1 = math.radians(lat1)
    lon1 = math.radians(lon1)
    lat2 = math.radians(lat2)
    lon2 = math.radians(lon2)

    lat_difference = lat2 - lat1
    lon_difference = lon2 - lon1

    value = (
        math.sin(lat_difference / 2) ** 2
        + math.cos(lat1)
        * math.cos(lat2)
        * math.sin(lon_difference / 2) ** 2
    )
    value = min(1.0, max(0.0, value))

    return earth_radius_km * 2 * math.atan2(
        math.sqrt(value),
        math.sqrt(1 - value),
    )



@app.get("/api/emergencies/{emergency_id}/recommendation")
def recommend_hospital_and_route(
    emergency_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    emergency = (
        db.query(models.Emergency)
        .filter(models.Emergency.id == emergency_id)
        .first()
    )

    if emergency is None:
        raise HTTPException(
            status_code=404,
            detail="Emergency not found."
        )

    hospitals = (
        db.query(models.Hospital)
        .filter(models.Hospital.is_active.is_(True))
        .all()
    )

    if not hospitals:
        raise HTTPException(
            status_code=404,
            detail="No active hospitals found."
        )

    # Select the nearest active hospital using straight-line distance.
    hospital = min(
        hospitals,
        key=lambda item: distance_km(
            emergency.pickup_latitude,
            emergency.pickup_longitude,
            item.latitude,
            item.longitude,
        ),
    )

    # Get the road graph loaded during application startup.
    road_graph = request.app.state.road_graph

    # Find the actual road route using Dijkstra.
    try:
        route_result = find_shortest_route(
            road_graph,
            emergency.pickup_latitude,
            emergency.pickup_longitude,
            hospital.latitude,
            hospital.longitude,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    # Calculate ETA using the configured average ambulance speed.
    eta_result = calculate_eta(
        route_result["total_distance_km"]
    )

    # Convert route coordinates into GeoJSON format for Leaflet.
    geometry = {
        "type": "LineString",
        "coordinates": [
            [point["longitude"], point["latitude"]]
            for point in route_result["route_coordinates"]
        ],
    }

    return {
        "emergency_id": emergency.id,
        "selection_method": "Nearest active hospital",
        "routing_algorithm": "Dijkstra",
        "hospital": {
            "id": hospital.id,
            "name": hospital.name,
            "address": hospital.address,
            "latitude": hospital.latitude,
            "longitude": hospital.longitude,
            "facilities": hospital.facilities or [],
        },
        "route": {
            "distance_km": route_result["total_distance_km"],
            "eta_minutes": math.ceil(eta_result["eta_minutes"]),
            "geometry": geometry,
            "number_of_route_nodes": route_result[
                "number_of_route_nodes"
            ],
            "start_snap_distance_m": route_result[
                "start_snap_distance_m"
            ],
            "end_snap_distance_m": route_result[
                "end_snap_distance_m"
            ],
        },
        "eta_note": (
            "Estimated using Dijkstra road distance and "
            f"{eta_result['average_speed_kmh']} km/h average speed. "
            "Live traffic is not included."
        ),
    }

def _build_route_payload(
    route_result,
    eta_model=None,
    traffic_level=2,
    weather=0,
):
    """Build a Leaflet route payload and optionally estimate ETA with Random Forest."""
    distance_km = route_result["total_distance_km"]
    geometry = {
        "type": "LineString",
        "coordinates": [
            [point["longitude"], point["latitude"]]
            for point in route_result["route_coordinates"]
        ],
    }

    # Keep the existing fixed-speed ETA for callers that do not pass the ML model.
    if eta_model is None:
        eta_result = calculate_eta(distance_km)
        eta_minutes = math.ceil(eta_result["eta_minutes"])
        eta_method = "Fixed average speed"
        average_speed_kmh = eta_result["average_speed_kmh"]
    else:
        # The current prototype has no live traffic/weather feed.
        # Use explicit baseline assumptions rather than claiming live conditions.
        current_hour = datetime.now().hour
        average_speed_kmh = 50.0
        eta_minutes = math.ceil(
            eta_model.predict_one([
                distance_km,
                traffic_level,
                current_hour,
                weather,
                average_speed_kmh,
            ])
        )
        eta_method = "Random Forest (simulated-data model)"

    return {
        "distance_km": distance_km,
        "eta_minutes": eta_minutes,
        "eta_method": eta_method,
        "eta_model_inputs": {
            "traffic_level": traffic_level if eta_model is not None else None,
            "time_of_day": datetime.now().hour if eta_model is not None else None,
            "weather": weather if eta_model is not None else None,
            "average_speed_kmh": average_speed_kmh,
            "assumption": (
                "Medium traffic and clear weather are assumed; "
                "live traffic/weather data is not connected."
                if eta_model is not None else None
            ),
        },
        "geometry": geometry,
        "number_of_route_nodes": route_result["number_of_route_nodes"],
        "start_snap_distance_m": route_result["start_snap_distance_m"],
        "end_snap_distance_m": route_result["end_snap_distance_m"],
        "average_speed_kmh": average_speed_kmh,
    }


def _get_emergency_or_404(emergency_id: int, db: Session):
    emergency = (
        db.query(models.Emergency)
        .filter(models.Emergency.id == emergency_id)
        .first()
    )
    if emergency is None:
        raise HTTPException(status_code=404, detail="Emergency not found.")
    return emergency


def _get_latest_emergency_ambulance_location(emergency_id: int, db: Session):
    location = (
        db.query(models.AmbulanceLocation)
        .filter(models.AmbulanceLocation.emergency_id == emergency_id)
        .order_by(models.AmbulanceLocation.recorded_at.desc())
        .first()
    )
    if location is None:
        raise HTTPException(
            status_code=404,
            detail="No ambulance GPS location has been saved for this emergency.",
        )
    return location


@app.get("/api/emergencies/{emergency_id}/ambulance-location")
def get_emergency_ambulance_location(
    emergency_id: int,
    db: Session = Depends(get_db),
):
    """Return the latest saved ambulance position for this emergency."""
    _get_emergency_or_404(emergency_id, db)
    location = _get_latest_emergency_ambulance_location(emergency_id, db)
    return {
        "emergency_id": emergency_id,
        "ambulance_id": location.ambulance_id,
        "latitude": location.latitude,
        "longitude": location.longitude,
        "recorded_at": location.recorded_at,
    }


@app.post("/api/emergencies/{emergency_id}/confirm-pickup")
def confirm_patient_pickup(
    emergency_id: int,
    db: Session = Depends(get_db),
):
    """Persist patient pickup so the hospital dashboard can start live tracking."""
    emergency = _get_emergency_or_404(emergency_id, db)

    try:
        emergency.status = "Picked Up"
        db.commit()
        db.refresh(emergency)
        return {
            "emergency_id": emergency.id,
            "status": emergency.status,
            "pickup_confirmed": True,
            "message": "Patient pickup confirmed.",
        }
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save patient pickup confirmation.",
        ) from error


@app.get("/api/emergencies/{emergency_id}/tracking-status")
def get_emergency_tracking_status(
    emergency_id: int,
    db: Session = Depends(get_db),
):
    """Return the persisted journey state used by the hospital dashboard."""
    emergency = _get_emergency_or_404(emergency_id, db)
    return {
        "emergency_id": emergency.id,
        "status": emergency.status,
        "pickup_confirmed": emergency.status in ("Picked Up", "In Transit"),
    }


@app.get("/api/emergencies/{emergency_id}/route-to-pickup")
def route_ambulance_to_pickup(
    emergency_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    """Route from the latest saved ambulance GPS position to the patient."""
    emergency = _get_emergency_or_404(emergency_id, db)
    ambulance_location = _get_latest_emergency_ambulance_location(
        emergency_id, db
    )

    try:
        result = find_shortest_route(
            request.app.state.road_graph,
            ambulance_location.latitude,
            ambulance_location.longitude,
            emergency.pickup_latitude,
            emergency.pickup_longitude,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    return {
        "emergency_id": emergency.id,
        "journey_stage": "ambulance_to_patient",
        "routing_algorithm": "Dijkstra",
        "origin": {
            "latitude": ambulance_location.latitude,
            "longitude": ambulance_location.longitude,
        },
        "destination": {
            "latitude": emergency.pickup_latitude,
            "longitude": emergency.pickup_longitude,
            "address": emergency.pickup_address,
        },
        "route": _build_route_payload(result),
        "eta_note": "Estimated using Dijkstra road distance and average ambulance speed. Live traffic is not included.",
    }


@app.get("/api/emergencies/{emergency_id}/route-to-hospital/{hospital_id}")
def route_ambulance_to_hospital(
    emergency_id: int,
    hospital_id: int,
    request: Request,
    after_pickup: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    """Route from patient pickup initially, or latest ambulance GPS after pickup."""
    emergency = _get_emergency_or_404(emergency_id, db)

    hospital = (
        db.query(models.Hospital)
        .filter(
            models.Hospital.id == hospital_id,
            models.Hospital.is_active.is_(True),
        )
        .first()
    )
    if hospital is None:
        raise HTTPException(
            status_code=404,
            detail="Selected active hospital not found.",
        )

    if after_pickup:
        ambulance_location = _get_latest_emergency_ambulance_location(
            emergency_id, db
        )
        origin_latitude = ambulance_location.latitude
        origin_longitude = ambulance_location.longitude
        journey_stage = "ambulance_to_hospital"
        origin_payload = {
            "latitude": origin_latitude,
            "longitude": origin_longitude,
            "type": "latest_ambulance_gps",
        }
    else:
        origin_latitude = emergency.pickup_latitude
        origin_longitude = emergency.pickup_longitude
        journey_stage = "pickup_to_hospital"
        origin_payload = {
            "latitude": origin_latitude,
            "longitude": origin_longitude,
            "address": emergency.pickup_address,
            "type": "patient_pickup",
        }

    try:
        result = find_shortest_route(
            request.app.state.road_graph,
            origin_latitude,
            origin_longitude,
            hospital.latitude,
            hospital.longitude,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    return {
        "emergency_id": emergency.id,
        "journey_stage": journey_stage,
        "routing_algorithm": "Dijkstra",
        "origin": origin_payload,
        "destination": {
            "latitude": hospital.latitude,
            "longitude": hospital.longitude,
            "name": hospital.name,
        },
        "hospital": {
            "id": hospital.id,
            "name": hospital.name,
            "address": hospital.address,
            "latitude": hospital.latitude,
            "longitude": hospital.longitude,
        },
        "route": _build_route_payload(
            result,
            eta_model=request.app.state.eta_model,
            traffic_level=2,
            weather=0,
        ),
        "eta_note": (
            "Route distance is calculated using Dijkstra. ETA is predicted by "
            "the Random Forest model trained on simulated data. Medium traffic "
            "and clear weather are assumed because live traffic/weather feeds "
            "are not connected."
        ),
    }


@app.post("/api/eta/predict")
def predict_ambulance_eta(
    details: ETAPredictionRequest,
    request: Request,
):
    """Predict journey duration using the loaded LIFEGRID Random Forest model."""
    model = request.app.state.eta_model

    features = [
        details.distance_km,
        details.traffic_level,
        details.time_of_day,
        details.weather,
        details.average_speed_kmh,
    ]

    try:
        predicted_minutes = model.predict_one(features)
    except (ValueError, RuntimeError) as error:
        raise HTTPException(
            status_code=422,
            detail=f"ETA prediction could not be calculated: {error}",
        ) from error

    return {
        "message": "ETA prediction successful",
        "prediction_method": "Random Forest",
        "distance_km": details.distance_km,
        "predicted_eta_minutes": round(predicted_minutes, 2),
        "data_note": "This model was trained on simulated data; results are for prototype testing, not validated real-world ambulance ETAs.",
    }
