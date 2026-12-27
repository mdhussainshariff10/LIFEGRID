import { useEffect, useMemo, useRef, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

import { lifegridApi } from "../api";

const PUNE_CENTER = [18.5204, 73.8567];

function FitMapToPoints({ positions }) {
  const map = useMap();

  useEffect(() => {
    if (positions.length === 1) {
      map.setView(positions[0], 15);
    } else if (positions.length > 1) {
      map.fitBounds(positions, { padding: [28, 28], maxZoom: 15 });
    }
  }, [map, positions]);

  return null;
}

// Lets the dispatcher choose the ambulance's position directly on the map.
function MapClickHandler({ enabled, onSelect }) {
  useMapEvents({
    click(event) {
      if (enabled) {
        onSelect({ lat: event.latlng.lat, lon: event.latlng.lng });
      }
    },
  });
  return null;
}

function isInsidePune(lat, lon) {
  return lat >= 18.20 && lat <= 18.80 && lon >= 73.40 && lon <= 74.10;
}

export default function AmbulanceDashboard({ user, onLogout }) {
  const [emergency, setEmergency] = useState("");
  const [otherFacility, setOtherFacility] = useState("");
  const [location, setLocation] = useState("");
  const [pickupCoordinates, setPickupCoordinates] = useState(null);
  const [ambulanceCoordinates, setAmbulanceCoordinates] = useState(null);
  const [ambulanceGpsAccuracy, setAmbulanceGpsAccuracy] = useState(null);
  const [ambulanceRoute, setAmbulanceRoute] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [recommendation, setRecommendation] = useState(null);
  const [emergencyId, setEmergencyId] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [etaLoading, setEtaLoading] = useState(false);
  const [notifyingHospitalId, setNotifyingHospitalId] = useState(null);
  const [etaCalculated, setEtaCalculated] = useState(false);
  const [pickupCompleted, setPickupCompleted] = useState(false);
  const [ambulanceLocationSource, setAmbulanceLocationSource] = useState(null);
  const [selectAmbulanceOnMap, setSelectAmbulanceOnMap] = useState(false);
  const [liveTracking, setLiveTracking] = useState(false);
  const lastLiveSaveRef = useRef(0);

  // Continuously update the blue ambulance marker while live GPS tracking is on.
  // Browser/Windows location must provide a valid position inside the Pune service area.
  useEffect(() => {
    if (!liveTracking) return undefined;

    if (!navigator.geolocation) {
      setLiveTracking(false);
      setMessage("This browser does not support live location tracking. Use the map selector instead.");
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      async (position) => {
        const point = {
          lat: Number(position.coords.latitude),
          lon: Number(position.coords.longitude),
        };
        const accuracy = Number(position.coords.accuracy);

        if (
          !Number.isFinite(point.lat) ||
          !Number.isFinite(point.lon) ||
          !Number.isFinite(accuracy) ||
          !isInsidePune(point.lat, point.lon) ||
          accuracy > 500
        ) {
          // Do not route using a coarse/out-of-area browser estimate. Stop the
          // repeated warning loop and let the dispatcher place the marker manually.
          setLiveTracking(false);
          const reason = Number.isFinite(accuracy) && accuracy > 500
            ? `GPS accuracy is too low (±${Math.round(accuracy)} m).`
            : "The browser returned a location outside the Pune service area.";
          setMessage(`${reason} Live tracking has been paused so an incorrect location is not used. Click “Select ambulance location on map” and choose the ambulance's actual position.`);
          return;
        }

        setAmbulanceCoordinates(point);
        setAmbulanceGpsAccuracy(accuracy);
        setAmbulanceLocationSource("gps");

        // Save at most once every 5 seconds to avoid flooding the backend.
        const now = Date.now();
        if (emergencyId && now - lastLiveSaveRef.current >= 5000) {
          lastLiveSaveRef.current = now;
          try {
            await lifegridApi.saveAmbulanceLocation(user?.email || "AMBULANCE-01", {
              latitude: point.lat,
              longitude: point.lon,
              emergency_id: emergencyId,
            });
          } catch (error) {
            setMessage(`Blue dot updated, but location could not be saved: ${error.message}`);
          }
        }
      },
      (error) => {
        const reason = error.code === 1
          ? "Live tracking permission was denied."
          : error.code === 2
            ? "Windows/browser could not determine a live location."
            : "Live GPS update timed out.";
        setMessage(`${reason} You can still use the manual map selector.`);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
    );

    setMessage("Live ambulance tracking started. The blue dot will update when the device reports new GPS positions.");
    return () => navigator.geolocation.clearWatch(watchId);
  }, [liveTracking, emergencyId, user?.email]);

  // Before pickup, the active journey is ambulance -> patient.
  // After pickup, it becomes ambulance -> recommended hospital.
  const activeJourney = pickupCompleted ? recommendation : ambulanceRoute;

  const routePositions = useMemo(() => {
    const routeCoordinates = activeJourney?.route?.geometry?.coordinates || [];
    return routeCoordinates
      .filter(
        (point) =>
          Array.isArray(point) &&
          point.length >= 2 &&
          Number.isFinite(Number(point[0])) &&
          Number.isFinite(Number(point[1]))
      )
      .map(([longitude, latitude]) => [Number(latitude), Number(longitude)]);
  }, [activeJourney]);

  // Keep this empty for rendering purposes: we display only one active route leg.
  const ambulanceRoutePositions = useMemo(() => [], []);

  const recommendedHospitalId = recommendation?.hospital?.id;

  const orderedHospitals = useMemo(
    () =>
      [...hospitals].sort((first, second) => {
        if (first.id === recommendedHospitalId) return -1;
        if (second.id === recommendedHospitalId) return 1;
        return (first.name || "").localeCompare(second.name || "");
      }),
    [hospitals, recommendedHospitalId]
  );

  const recommendedHospital = useMemo(
    () => hospitals.find((hospital) => hospital.id === recommendedHospitalId)
      || recommendation?.hospital
      || null,
    [hospitals, recommendedHospitalId, recommendation]
  );

  // Fit the map around the pickup, ambulance, hospital, and available routes.
  const mapPositions = useMemo(() => {
    const points = [...routePositions, ...ambulanceRoutePositions];

    if (pickupCoordinates) {
      points.push([pickupCoordinates.lat, pickupCoordinates.lon]);
    }
    if (ambulanceCoordinates) {
      points.push([ambulanceCoordinates.lat, ambulanceCoordinates.lon]);
    }
    if (
      recommendedHospital &&
      Number.isFinite(Number(recommendedHospital.latitude)) &&
      Number.isFinite(Number(recommendedHospital.longitude))
    ) {
      points.push([
        Number(recommendedHospital.latitude),
        Number(recommendedHospital.longitude),
      ]);
    }

    if (points.length === 0) {
      hospitals.forEach((hospital) => {
        if (
          Number.isFinite(Number(hospital.latitude)) &&
          Number.isFinite(Number(hospital.longitude))
        ) {
          points.push([Number(hospital.latitude), Number(hospital.longitude)]);
        }
      });
    }
    return points;
  }, [
    routePositions,
    ambulanceRoutePositions,
    pickupCoordinates,
    ambulanceCoordinates,
    recommendedHospital,
    hospitals,
  ]);

  function captureLocation() {
    if (!navigator.geolocation) {
      setMessage("This browser does not support location capture. Use the map selector instead.");
      return;
    }

    setMessage("Requesting a fresh ambulance location from your browser…");

    navigator.geolocation.getCurrentPosition(
      async ({ coords, timestamp }) => {
        const point = {
          lat: Number(coords.latitude),
          lon: Number(coords.longitude),
        };
        const accuracy = Number(coords.accuracy);
        const ageSeconds = Math.max(0, (Date.now() - timestamp) / 1000);

        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon) || !Number.isFinite(accuracy)) {
          setMessage("The browser returned invalid coordinates. Use the map selector instead.");
          return;
        }
        if (!isInsidePune(point.lat, point.lon)) {
          // The browser supplied a location outside LIFEGRID's Pune service
          // area. Never save or route from it; switch directly to manual map
          // selection so the dispatcher can choose the real ambulance position.
          setLiveTracking(false);
          setAmbulanceGpsAccuracy(accuracy);
          setAmbulanceLocationSource(null);
          setAmbulanceRoute(null);
          setSelectAmbulanceOnMap(true);
          setMessage(`Browser GPS returned ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}, which is outside the Pune service area. GPS was not saved. Map selection is now active — click the ambulance's actual position on the map.`);
          return;
        }
        if (accuracy > 500) {
          setAmbulanceCoordinates(null);
          setAmbulanceGpsAccuracy(accuracy);
          setAmbulanceLocationSource(null);
          setAmbulanceRoute(null);
          setSelectAmbulanceOnMap(true);
          setMessage(`Browser location accuracy is ±${Math.round(accuracy)} m, which is too imprecise (maximum accepted: 500 m). GPS was not saved. Map selection is now active — click the ambulance's actual position.`);
          return;
        }
        if (ageSeconds > 30) {
          setAmbulanceCoordinates(null);
          setAmbulanceLocationSource(null);
          setAmbulanceRoute(null);
          setMessage("The browser returned an old location. Please try again or select the location on the map.");
          return;
        }

        setAmbulanceCoordinates(point);
        setAmbulanceGpsAccuracy(accuracy);
        setAmbulanceLocationSource("gps");
        setAmbulanceRoute(null);
        setSelectAmbulanceOnMap(false);

        if (emergencyId) {
          try {
            await lifegridApi.saveAmbulanceLocation(user?.email || "AMBULANCE-01", {
              latitude: point.lat,
              longitude: point.lon,
              emergency_id: emergencyId,
            });
            setMessage(`Ambulance GPS saved: ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)} (accuracy ±${Math.round(accuracy)} m).`);
          } catch (error) {
            setMessage(`GPS captured, but could not save it: ${error.message}`);
          }
        } else {
          setMessage(`Ambulance GPS captured: ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}. It will be saved when you register the emergency.`);
        }
      },
      (error) => {
        const reason = error.code === 1
          ? "Location permission was denied. You can still select the ambulance position on the map."
          : error.code === 2
            ? "The browser could not determine your location. Select the ambulance position on the map."
            : "GPS request timed out. Select the ambulance position on the map instead.";
        setMessage(reason);
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
    );
  }

  async function selectAmbulanceLocationOnMap(point) {
    if (!isInsidePune(point.lat, point.lon)) {
      setMessage("Please select a location inside the Pune service area.");
      return;
    }

    setLiveTracking(false);
    setAmbulanceCoordinates(point);
    setAmbulanceGpsAccuracy(null);
    setAmbulanceLocationSource("map");
    setAmbulanceRoute(null);
    setSelectAmbulanceOnMap(false);

    if (emergencyId) {
      try {
        await lifegridApi.saveAmbulanceLocation(user?.email || "AMBULANCE-01", {
          latitude: point.lat,
          longitude: point.lon,
          emergency_id: emergencyId,
        });
        setMessage(`Ambulance position selected and saved from the map: ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}.`);
      } catch (error) {
        setMessage(`Map position selected, but could not save it: ${error.message}`);
      }
    } else {
      setMessage(`Ambulance position selected on map: ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}. Register the emergency to save it.`);
    }
  }

  async function findHospitals(event) {
    event.preventDefault();

    const emergencyType =
      emergency === "Other" ? otherFacility.trim() : emergency;

    if (!emergencyType) {
      setMessage("Please select or enter the emergency type.");
      return;
    }

    if (!location.trim()) {
      setMessage("Please enter the pickup address or landmark.");
      return;
    }

    setLoading(true);
    setRecommendation(null);
    setHospitals([]);
    setEmergencyId(null);
    setEtaCalculated(false);
    setPickupCompleted(false);
    setMessage("Finding the pickup location…");

    try {
      // Resolve the typed address instead of relying on the browser's GPS.
      const geocoded = await lifegridApi.geocodePickupAddress(location.trim());
      const latitude = Number(
        geocoded?.latitude ?? geocoded?.lat ?? geocoded?.pickup_latitude
      );
      const longitude = Number(
        geocoded?.longitude ?? geocoded?.lon ?? geocoded?.lng ?? geocoded?.pickup_longitude
      );

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new Error("Address lookup did not return valid coordinates. Try a more complete Pune address.");
      }

      const pickupPoint = { lat: latitude, lon: longitude };
      setPickupCoordinates(pickupPoint);

      const createdEmergency = await lifegridApi.registerEmergency({
        emergency_type: emergencyType,
        pickup_address: location.trim(),
        pickup_latitude: latitude,
        pickup_longitude: longitude,
        patient_name: null,
        patient_phone: null,
      });

      const newEmergencyId =
        createdEmergency?.emergency_id ?? createdEmergency?.id;
      if (newEmergencyId == null) {
        throw new Error("Emergency was registered, but the response did not include an emergency ID.");
      }
      setEmergencyId(newEmergencyId);

      // Save the ambulance GPS separately; never replace the patient's pickup address.
      if (ambulanceCoordinates) {
        try {
          await lifegridApi.saveAmbulanceLocation(
            user?.email || "AMBULANCE-01",
            {
              latitude: ambulanceCoordinates.lat,
              longitude: ambulanceCoordinates.lon,
              emergency_id: newEmergencyId,
            }
          );
        } catch (gpsSaveError) {
          console.warn("Ambulance GPS could not be saved:", gpsSaveError);
        }
      }

      const hospitalRecords = await lifegridApi.getHospitals();
      setHospitals(Array.isArray(hospitalRecords) ? hospitalRecords : []);

      const routeResult = await lifegridApi.getRecommendation(newEmergencyId);
      if (!routeResult?.hospital?.id) {
        throw new Error("No suitable hospital recommendation was returned.");
      }

      // Show the pickup and hospital on the map immediately.
      setRecommendation(routeResult);
      setAmbulanceRoute(null);
      setMessage(
        `Emergency registered. Pickup location found: ${geocoded?.display_name || location.trim()}. Recommended hospital: ${routeResult.hospital.name}. Select Calculate ETA to calculate the detailed road route and ETA.`
      );
    } catch (error) {
      setMessage(error.message || "Could not register the emergency.");
    } finally {
      setLoading(false);
    }
  }

  async function calculateEta() {
    if (!emergencyId || !recommendedHospitalId) {
      setMessage("Register the emergency and select a recommended hospital first.");
      return;
    }

    setEtaLoading(true);
    setMessage(pickupCompleted
      ? "Calculating the remaining ambulance-to-hospital route…"
      : "Calculating the ambulance-to-patient pickup route…");

    try {
      if (!pickupCompleted) {
        // Before pickup, do NOT request or display the pickup-to-hospital route.
        if (!ambulanceCoordinates) {
          throw new Error("Set the ambulance's current location using GPS or the map selector before calculating the route to the patient.");
        }

        const pickupRoute = await lifegridApi.getRouteToPickup(emergencyId);
        if (!pickupRoute?.route?.geometry?.coordinates?.length) {
          throw new Error("The backend did not return an ambulance-to-patient road route.");
        }

        setAmbulanceRoute(pickupRoute);
        setEtaCalculated(true);
        setMessage("Ambulance-to-patient route calculated. After reaching and collecting the patient, press Patient Picked Up to calculate the hospital route.");
      } else {
        // After pickup, save the latest displayed ambulance coordinates and
        // request only the ambulance-to-hospital route.
        if (ambulanceCoordinates) {
          await lifegridApi.saveAmbulanceLocation(user?.email || "AMBULANCE-01", {
            latitude: ambulanceCoordinates.lat,
            longitude: ambulanceCoordinates.lon,
            emergency_id: emergencyId,
          });
        }

        const detailedRoute = await lifegridApi.getRouteToHospital(
          emergencyId,
          recommendedHospitalId,
          true
        );

        if (!detailedRoute?.route?.geometry?.coordinates?.length) {
          throw new Error("The backend did not return the updated ambulance-to-hospital route.");
        }

        setAmbulanceRoute(null);
        setRecommendation((current) => ({
          ...(current || {}),
          ...detailedRoute,
          hospital: detailedRoute.hospital || current?.hospital,
          route: detailedRoute.route,
        }));
        setEtaCalculated(true);
        setMessage("Updated ambulance-to-hospital road route and ETA calculated successfully.");
      }
    } catch (error) {
      setMessage(error.message || "Could not calculate the route and ETA.");
    } finally {
      setEtaLoading(false);
    }
  }

  async function markPatientPickedUp() {
    if (!emergencyId || !recommendedHospitalId) {
      setMessage("Register the emergency and get a hospital recommendation first.");
      return;
    }

    setEtaLoading(true);
    setMessage("Confirming patient pickup and updating the ambulance location…");

    try {
      let latest = ambulanceCoordinates;
      let accuracy = ambulanceGpsAccuracy;
      let source = ambulanceLocationSource;

      // Use a deliberately selected map position when available. Otherwise,
      // request GPS and validate it before saving or routing.
      if (source !== "map" || !latest) {
        if (!navigator.geolocation) {
          throw new Error("GPS is unavailable. Select the ambulance position on the map first.");
        }
        const position = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 0,
          });
        });
        latest = {
          lat: Number(position.coords.latitude),
          lon: Number(position.coords.longitude),
        };
        accuracy = Number(position.coords.accuracy);
        const ageSeconds = Math.max(0, (Date.now() - position.timestamp) / 1000);

        if (!Number.isFinite(latest.lat) || !Number.isFinite(latest.lon) || !isInsidePune(latest.lat, latest.lon)) {
          throw new Error("Browser GPS returned a location outside Pune. Select the ambulance's current position on the map, then press Patient Picked Up again.");
        }
        if (!Number.isFinite(accuracy) || accuracy > 500) {
          throw new Error(`Browser GPS accuracy is too low (±${Math.round(accuracy || 0)} m; maximum accepted: 500 m). Select the ambulance's current position on the map, then press Patient Picked Up again.`);
        }
        if (ageSeconds > 30) {
          throw new Error("Browser GPS reading is outdated. Select the ambulance position on the map or try GPS again.");
        }
        source = "gps";
      }

      await lifegridApi.saveAmbulanceLocation(user?.email || "AMBULANCE-01", {
        latitude: latest.lat,
        longitude: latest.lon,
        emergency_id: emergencyId,
      });

      // Persist pickup confirmation so the Hospital Dashboard knows when
      // to switch from waiting to ambulance-to-hospital live tracking.
      await lifegridApi.confirmPatientPickup(emergencyId);

      setAmbulanceCoordinates(latest);
      setAmbulanceGpsAccuracy(source === "gps" ? accuracy : null);
      setAmbulanceLocationSource(source);

      const updatedRoute = await lifegridApi.getRouteToHospital(
        emergencyId,
        recommendedHospitalId,
        true
      );
      if (!updatedRoute?.route?.geometry?.coordinates?.length) {
        throw new Error("The backend did not return the updated hospital route.");
      }

      setRecommendation((current) => ({
        ...(current || {}),
        ...updatedRoute,
        hospital: updatedRoute.hospital || current?.hospital,
        route: updatedRoute.route,
      }));
      setAmbulanceRoute(null);
      setPickupCompleted(true);
      setLiveTracking(true);
      setEtaCalculated(true);
      setMessage(`Patient pickup confirmed. Route recalculated from the ${source === "map" ? "map-selected" : "GPS"} ambulance position to ${updatedRoute.hospital?.name || recommendedHospital?.name || "the recommended hospital"}.${source === "gps" && Number.isFinite(accuracy) ? ` GPS accuracy ±${Math.round(accuracy)} m.` : ""}`);
    } catch (error) {
      const reason = error.code === 1
        ? "GPS permission was denied. Select the ambulance position on the map instead."
        : error.code === 2
          ? "The device could not determine its current location. Select the ambulance position on the map instead."
          : error.code === 3
            ? "GPS capture timed out. Select the ambulance position on the map instead."
            : error.message || "Could not confirm pickup and recalculate the route.";
      setMessage(reason);
    } finally {
      setEtaLoading(false);
    }
  }

  async function notifyHospital(hospital) {
    if (!emergencyId) {
      setMessage("Register an emergency before notifying a hospital.");
      return;
    }

    setNotifyingHospitalId(hospital.id);
    try {
      await lifegridApi.notifyHospital(emergencyId, hospital.id);
      setMessage(`Notification recorded for ${hospital.name}.`);
    } catch (error) {
      setMessage(error.message || "Could not record the notification.");
    } finally {
      setNotifyingHospitalId(null);
    }
  }

  return (
    <div className="app-shell">
      <header className="dash-header">
        <a className="brand" href="#top">LIFEGRID</a>
        <div className="dash-user">
          <span>Ambulance</span>
          <button className="text-button" onClick={onLogout}>Sign out</button>
        </div>
      </header>

      <main id="top">
        <section className="page-intro">
          <p className="eyebrow">AMBULANCE / DISPATCH</p>
          <h1>Emergency dashboard</h1>
          <p>
            Register an emergency, find the nearest hospital, and calculate its
            road route and estimated arrival time.
          </p>
        </section>

        <div className="feature-grid">
          <section className="panel request-panel">
            <p className="eyebrow">NEW EMERGENCY</p>
            <h2>Emergency details</h2>

            <form onSubmit={findHospitals}>
              <label htmlFor="emergency-type">Emergency type</label>
              <select
                id="emergency-type"
                value={emergency}
                onChange={(event) => setEmergency(event.target.value)}
                required
              >
                <option value="">Select a type</option>
                <option>Trauma</option>
                <option>Cardiac</option>
                <option>Stroke</option>
                <option>Maternity</option>
                <option>Other</option>
              </select>

              {emergency === "Other" && (
                <>
                  <label htmlFor="other-facility">Emergency type</label>
                  <input
                    id="other-facility"
                    value={otherFacility}
                    onChange={(event) => setOtherFacility(event.target.value)}
                    placeholder="Enter the emergency type"
                    required
                  />
                </>
              )}

              <label htmlFor="pickup-location">Pickup location</label>
              <input
                id="pickup-location"
                value={location}
                onChange={(event) => {
                  setLocation(event.target.value);
                  setPickupCoordinates(null);
                  setEmergencyId(null);
                  setRecommendation(null);
                  setEtaCalculated(false);
                  setPickupCompleted(false);
                  setAmbulanceRoute(null);
                }}
                placeholder="Type an address or landmark in Pune"
                required
              />

              <button
                className="secondary-button"
                type="button"
                onClick={captureLocation}
              >
                Use current GPS location (optional)
              </button>

              <button
                className="secondary-button"
                type="button"
                onClick={() => setLiveTracking((current) => !current)}
                style={{ marginTop: "8px" }}
              >
                {liveTracking ? "Stop live ambulance tracking" : "Start live ambulance tracking"}
              </button>

              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setSelectAmbulanceOnMap((current) => !current);
                  setMessage(selectAmbulanceOnMap
                    ? "Map selection cancelled."
                    : "Click the map below at the ambulance's actual current position in Pune.");
                }}
                style={{ marginTop: "8px" }}
              >
                {selectAmbulanceOnMap ? "Cancel map selection" : "Select ambulance location on map"}
              </button>
              <p className="field-hint">If browser GPS reports a position outside Pune or has poor accuracy, LIFEGRID will reject it and activate the map selector. Click the ambulance's actual position on the map. Manual positions do not move automatically.</p>

              {pickupCoordinates && (
                <p className="field-hint">
                  Patient pickup coordinates: {pickupCoordinates.lat.toFixed(5)},{" "}
                  {pickupCoordinates.lon.toFixed(5)}
                </p>
              )}
              {ambulanceCoordinates && (
                <p className="field-hint">
                  Ambulance {ambulanceLocationSource === "map" ? "map-selected location" : "GPS"}: {ambulanceCoordinates.lat.toFixed(5)},{" "}
                  {ambulanceCoordinates.lon.toFixed(5)}
                  {ambulanceLocationSource === "map" ? " (manual map selection)" : ambulanceGpsAccuracy != null ? ` (accuracy ±${Math.round(ambulanceGpsAccuracy)} m)` : ""}
                </p>
              )}

              <button
                className="primary-button"
                type="submit"
                disabled={loading}
              >
                {loading ? "Finding hospital…" : "Register and find hospital"}
              </button>
            </form>

            {emergencyId && recommendedHospitalId && (
              <button
                className="primary-button"
                type="button"
                onClick={calculateEta}
                disabled={etaLoading}
                style={{ marginTop: "10px" }}
              >
                {etaLoading
                  ? "Calculating ETA…"
                  : etaCalculated
                    ? "Recalculate ETA"
                    : "Calculate ETA"}
              </button>
            )}

            {emergencyId && recommendedHospitalId && !pickupCompleted && (
              <button
                className="secondary-button"
                type="button"
                onClick={markPatientPickedUp}
                disabled={etaLoading}
                style={{ marginTop: "10px" }}
              >
                {etaLoading ? "Updating journey…" : "Patient Picked Up — Recalculate Hospital ETA"}
              </button>
            )}

            {pickupCompleted && (
              <p className="field-hint">
                Patient pickup confirmed. The displayed route now starts from the ambulance's latest GPS location and ends at the recommended hospital.
              </p>
            )}

            {message && (
              <p className="form-message" role="status">{message}</p>
            )}
          </section>

          <section className="panel">
            <p className="eyebrow">HOSPITAL MATCHING</p>
            <h2>Hospitals</h2>

            {hospitals.length === 0 ? (
              <div className="empty-content">
                <h3>No hospital search yet</h3>
                <p>Enter the emergency details to locate the pickup point and load hospital recommendations.</p>
              </div>
            ) : (
              <div className="hospital-list">
                {orderedHospitals.map((hospital) => {
                  const isRecommended = hospital.id === recommendedHospitalId;
                  const facilities = Array.isArray(hospital.facilities)
                    ? hospital.facilities
                    : [];

                  return (
                    <article className="hospital-item" key={hospital.id}>
                      <div>
                        {isRecommended && <p className="eyebrow">NEAREST RECOMMENDATION</p>}
                        <h3>{hospital.name}</h3>
                        <p>{hospital.address}</p>
                        <p>{facilities.length ? facilities.join(", ") : "Facility details not supplied"}</p>
                        <p>
                          {Number(hospital.available_beds) > 0
                            ? `${hospital.available_beds} listed beds`
                            : "Bed count not supplied"}
                        </p>
                      </div>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => notifyHospital(hospital)}
                        disabled={!emergencyId || notifyingHospitalId === hospital.id}
                      >
                        {notifyingHospitalId === hospital.id ? "Recording…" : "Notify hospital"}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel route-placeholder">
            <p className="eyebrow">MAP &amp; ROUTE</p>
            <h2>Ambulance route</h2>

            {recommendation ? (
              <div className="route-summary">
                <p>
                  <strong>{pickupCompleted ? "Journey starts from current ambulance location:" : "Journey starts from ambulance location:"}</strong>{" "}
                  {ambulanceCoordinates
                    ? `${ambulanceCoordinates.lat.toFixed(5)}, ${ambulanceCoordinates.lon.toFixed(5)}`
                    : "Ambulance location not set"}
                </p>
                <p>
                  <strong>Destination:</strong>{" "}
                  {pickupCompleted
                    ? (recommendation.hospital?.name || "Recommended hospital")
                    : "Patient pickup location"}
                </p>
                {(pickupCompleted ? recommendation.route : ambulanceRoute?.route) && (
                  <>
                    <p>
                      <strong>Distance:</strong>{" "}
                      {(pickupCompleted ? recommendation.route : ambulanceRoute.route).distance_km ?? "—"} km
                      {etaCalculated && (
                        <>
                          {" · "}
                          <strong>Random Forest ETA:</strong>{" "}
                          {(pickupCompleted ? recommendation.route : ambulanceRoute.route).eta_minutes ?? "—"} min
                        </>
                      )}
                    </p>
                    {etaCalculated && (pickupCompleted ? recommendation.route : ambulanceRoute.route).eta_method && (
                      <p className="field-hint">
                        ETA method: {(pickupCompleted ? recommendation.route : ambulanceRoute.route).eta_method}
                      </p>
                    )}
                    {etaCalculated && (
                      <p className="field-hint">
                        {recommendation.eta_note ||
                          (pickupCompleted ? recommendation.route : ambulanceRoute.route).eta_model_inputs?.assumption ||
                          "Prototype ETA estimate; live traffic and weather are not connected."}
                      </p>
                    )}
                  </>
                )}
                {!etaCalculated && (
                  <p className="field-hint">
                    Select Calculate ETA to show the ambulance-to-patient route. After collecting the patient, press Patient Picked Up to switch the route to ambulance-to-hospital.
                  </p>
                )}
              </div>
            ) : (
              <p className="field-hint">
                Enter a pickup address and register an emergency to show the pickup location and recommended hospital.
              </p>
            )}

            {selectAmbulanceOnMap && (
              <p className="form-message" role="status">
                Map selection is active: click the ambulance's actual position inside Pune. The blue marker will move there.
              </p>
            )}
            <div
              style={{
                height: "380px",
                width: "100%",
                overflow: "hidden",
                borderRadius: "14px",
                marginTop: "16px",
              }}
            >
              <MapContainer
                center={pickupCoordinates ? [pickupCoordinates.lat, pickupCoordinates.lon] : PUNE_CENTER}
                zoom={12}
                scrollWheelZoom
                style={{ height: "100%", width: "100%", cursor: selectAmbulanceOnMap ? "crosshair" : "grab" }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                <FitMapToPoints positions={mapPositions} />
                <MapClickHandler
                  enabled={selectAmbulanceOnMap}
                  onSelect={selectAmbulanceLocationOnMap}
                />

                {pickupCoordinates && (
                  <CircleMarker
                    center={[pickupCoordinates.lat, pickupCoordinates.lon]}
                    radius={10}
                    pathOptions={{
                      color: "#8a4b00",
                      fillColor: "#ffb020",
                      fillOpacity: 1,
                      weight: 3,
                    }}
                  >
                    <Popup>
                      <strong>Pickup location</strong>
                      <br />
                      {location}
                    </Popup>
                  </CircleMarker>
                )}

                {ambulanceCoordinates && (
                  <CircleMarker
                    center={[ambulanceCoordinates.lat, ambulanceCoordinates.lon]}
                    radius={10}
                    pathOptions={{
                      color: "#075985",
                      fillColor: "#38bdf8",
                      fillOpacity: 1,
                      weight: 3,
                    }}
                  >
                    <Popup>
                      <strong>Ambulance current location</strong>
                      <br />
                      {ambulanceCoordinates.lat.toFixed(5)},{" "}
                      {ambulanceCoordinates.lon.toFixed(5)}
                    </Popup>
                  </CircleMarker>
                )}

                {hospitals.map((hospital) => {
                  const latitude = Number(hospital.latitude);
                  const longitude = Number(hospital.longitude);
                  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

                  const isRecommended = hospital.id === recommendedHospitalId;
                  return (
                    <CircleMarker
                      key={hospital.id}
                      center={[latitude, longitude]}
                      radius={isRecommended ? 10 : 6}
                      pathOptions={{
                        color: isRecommended ? "#b42318" : "#126e64",
                        fillColor: isRecommended ? "#dc4c3e" : "#22a98b",
                        fillOpacity: 0.9,
                      }}
                    >
                      <Popup>
                        <strong>{hospital.name}</strong>
                        <br />
                        {hospital.address}
                        {isRecommended && <p>Recommended hospital</p>}
                      </Popup>
                    </CircleMarker>
                  );
                })}

                {routePositions.length > 1 && (
                  <Polyline
                    positions={routePositions}
                    pathOptions={{
                      color: pickupCompleted ? "#b42318" : "#0284c7",
                      weight: 5,
                      opacity: 0.95,
                    }}
                  />
                )}
              </MapContainer>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
