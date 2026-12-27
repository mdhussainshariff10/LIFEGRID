import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";

const initialCenter = [12.2958, 76.6394]; // Mysuru

function MapClickHandler({ onPickLocation }) {
  useMapEvents({
    click(event) {
      onPickLocation({
        lat: event.latlng.lat,
        lon: event.latlng.lng,
      });
    },
  });

  return null;
}

function FitMap({ ambulanceLocation, pickup, destination, routePositions }) {
  const map = useMap();

  useEffect(() => {
    if (routePositions?.length > 1) {
      map.fitBounds(routePositions, { padding: [35, 35] });
      return;
    }

    const points = [];
    if (ambulanceLocation) points.push([ambulanceLocation.lat, ambulanceLocation.lon]);
    if (pickup) points.push([pickup.lat, pickup.lon]);
    if (destination) points.push([destination.lat, destination.lon]);

    if (points.length > 1) {
      map.fitBounds(points, { padding: [45, 45], maxZoom: 15 });
    } else if (points.length === 1) {
      map.flyTo(points[0], 15);
    }
  }, [map, ambulanceLocation, pickup, destination, routePositions]);

  return null;
}

export default function MapView({
  ambulanceLocation,
  pickup,
  destination,
  routePositions = [],
  onPickLocation,
}) {
  return (
    <div className="map-shell">
      <MapContainer
        center={initialCenter}
        zoom={12}
        scrollWheelZoom
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <MapClickHandler onPickLocation={onPickLocation} />
        <FitMap
          ambulanceLocation={ambulanceLocation}
          pickup={pickup}
          destination={destination}
          routePositions={routePositions}
        />

        {routePositions.length > 1 && (
          <Polyline
            positions={routePositions}
            pathOptions={{ color: "#7969e6", weight: 6, opacity: 0.9 }}
          />
        )}

        {ambulanceLocation && (
          <CircleMarker
            center={[ambulanceLocation.lat, ambulanceLocation.lon]}
            radius={10}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#2478e5",
              fillOpacity: 1,
            }}
          >
            <Popup>Ambulance current GPS location</Popup>
          </CircleMarker>
        )}

        {pickup && (
          <CircleMarker
            center={[pickup.lat, pickup.lon]}
            radius={10}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#22a06b",
              fillOpacity: 1,
            }}
          >
            <Popup>Patient pickup location</Popup>
          </CircleMarker>
        )}

        {destination && (
          <CircleMarker
            center={[destination.lat, destination.lon]}
            radius={10}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#7b61d1",
              fillOpacity: 1,
            }}
          >
            <Popup>Selected hospital</Popup>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
