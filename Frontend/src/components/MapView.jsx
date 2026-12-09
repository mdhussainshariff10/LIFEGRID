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

const initialCenter = [20.5937, 78.9629];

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

function FitMap({ pickup, destination, routePositions }) {
  const map = useMap();

  useEffect(() => {
    if (routePositions?.length > 1) {
      map.fitBounds(routePositions, { padding: [35, 35] });
    } else if (pickup) {
      map.flyTo([pickup.lat, pickup.lon], 14);
    } else if (destination) {
      map.flyTo([destination.lat, destination.lon], 14);
    }
  }, [map, pickup, destination, routePositions]);

  return null;
}

export default function MapView({
  pickup,
  destination,
  routePositions = [],
  onPickLocation,
}) {
  return (
    <div className="map-shell">
      <MapContainer
        center={initialCenter}
        zoom={5}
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

        {pickup && (
          <CircleMarker
            center={[pickup.lat, pickup.lon]}
            radius={9}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#ff8068",
              fillOpacity: 1,
            }}
          >
            <Popup>Ambulance pickup</Popup>
          </CircleMarker>
        )}

        {destination && (
          <CircleMarker
            center={[destination.lat, destination.lon]}
            radius={9}
            pathOptions={{
              color: "#ffffff",
              weight: 3,
              fillColor: "#5c4bc8",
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