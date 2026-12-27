import { useEffect, useMemo, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  Polyline,
  TileLayer,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { lifegridApi } from "../api";

const MYSURU_CENTER = [12.2958, 76.6394];

function FitMapToPoints({ positions }) {
  const map = useMap();

  useEffect(() => {
    if (positions.length === 1) {
      map.setView(positions[0], 14);
    } else if (positions.length > 1) {
      map.fitBounds(positions, { padding: [30, 30], maxZoom: 14 });
    }
  }, [map, positions]);

  return null;
}

const SELECTED_HOSPITAL_KEY = "lifegrid-selected-hospital-id";

export default function HospitalDashboard({ onLogout }) {
  const [hospitals, setHospitals] = useState([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState(
    () => localStorage.getItem(SELECTED_HOSPITAL_KEY) || ""
  );
  const [notifications, setNotifications] = useState([]);
  const [loadingHospitals, setLoadingHospitals] = useState(true);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [message, setMessage] = useState("");
  const [ambulanceLocations, setAmbulanceLocations] = useState({});
  const [locationRefreshTime, setLocationRefreshTime] = useState(null);
  const [locationErrors, setLocationErrors] = useState({});
  const [ambulanceRoutes, setAmbulanceRoutes] = useState({});
  const [routeErrors, setRouteErrors] = useState({});
  const [pickupStatuses, setPickupStatuses] = useState({});

  const selectedHospital = hospitals.find(
    (hospital) => String(hospital.id) === String(selectedHospitalId)
  );

  async function refreshHospitals() {
    setLoadingHospitals(true);
    setMessage("");

    try {
      const records = await lifegridApi.getHospitals();
      const list = Array.isArray(records) ? records : [];
      setHospitals(list);

      const savedSelectionExists = list.some(
        (hospital) => String(hospital.id) === String(selectedHospitalId)
      );

      if (selectedHospitalId && !savedSelectionExists) {
        setSelectedHospitalId("");
        localStorage.removeItem(SELECTED_HOSPITAL_KEY);
      }
    } catch (error) {
      setMessage(error.message || "Could not load the hospital directory.");
    } finally {
      setLoadingHospitals(false);
    }
  }

  async function refreshNotifications(hospitalId = selectedHospitalId) {
    if (!hospitalId) {
      setNotifications([]);
      return;
    }

    setLoadingNotifications(true);
    setMessage("");

    try {
      const records = await lifegridApi.getHospitalNotifications(hospitalId);
      setNotifications(Array.isArray(records) ? records : []);
    } catch (error) {
      setNotifications([]);
      setMessage(error.message || "Could not load hospital notifications.");
    } finally {
      setLoadingNotifications(false);
    }
  }

  useEffect(() => {
    refreshHospitals();
  }, []);

  useEffect(() => {
    refreshNotifications(selectedHospitalId);
  }, [selectedHospitalId]);

  // Poll pickup state first. Only after pickup is confirmed do we fetch
  // ambulance GPS and calculate the live ambulance-to-hospital route.
  useEffect(() => {
    if (!selectedHospitalId || notifications.length === 0) {
      setAmbulanceLocations({});
      setLocationErrors({});
      setAmbulanceRoutes({});
      setRouteErrors({});
      setPickupStatuses({});
      return undefined;
    }

    let cancelled = false;
    let inFlight = false;

    async function refreshAmbulanceTracking() {
      if (inFlight) return;
      inFlight = true;

      try {
        const emergencyIds = [
          ...new Set(
            notifications
              .map((item) => Number(item.emergency_id))
              .filter((id) => Number.isInteger(id) && id > 0)
          ),
        ];

        const results = await Promise.all(
          emergencyIds.map(async (emergencyId) => {
            let status;
            try {
              status = await lifegridApi.getEmergencyTrackingStatus(emergencyId);
            } catch (error) {
              return {
                emergencyId,
                pickupStatus: "Pickup status unavailable",
                pickedUp: false,
                location: null,
                route: null,
                error: error.message || "Could not check patient pickup status.",
              };
            }

            const pickedUp = Boolean(status?.pickup_confirmed);
            if (!pickedUp) {
              return {
                emergencyId,
                pickupStatus: status?.status || "Waiting for patient pickup",
                pickedUp: false,
                location: null,
                route: null,
              };
            }

            try {
              const location = await lifegridApi.getEmergencyAmbulanceLocation(emergencyId);
              const route = await lifegridApi.getRouteToHospital(
                emergencyId,
                selectedHospitalId,
                true
              );

              return {
                emergencyId,
                pickupStatus: status?.status || "Picked Up",
                pickedUp: true,
                location,
                route,
              };
            } catch (error) {
              // Keep confirmed pickup state even if GPS/route refresh fails.
              return {
                emergencyId,
                pickupStatus: status?.status || "Picked Up",
                pickedUp: true,
                location: null,
                route: null,
                error: error.message || "Could not refresh ambulance tracking.",
              };
            }
          })
        );

        if (cancelled) return;

        const nextLocations = {};
        const nextLocationErrors = {};
        const nextRoutes = {};
        const nextRouteErrors = {};
        const nextPickupStatuses = {};

        results.forEach((result) => {
          nextPickupStatuses[result.emergencyId] = {
            pickedUp: result.pickedUp,
            status: result.pickupStatus,
          };

          if (result.location) nextLocations[result.emergencyId] = result.location;
          if (result.route) nextRoutes[result.emergencyId] = result.route;
          if (result.error) {
            if (result.pickedUp) nextRouteErrors[result.emergencyId] = result.error;
            else nextLocationErrors[result.emergencyId] = result.error;
          }
        });

        setPickupStatuses(nextPickupStatuses);
        setAmbulanceLocations(nextLocations);
        setLocationErrors(nextLocationErrors);
        setAmbulanceRoutes(nextRoutes);
        setRouteErrors(nextRouteErrors);
        setLocationRefreshTime(new Date());
      } finally {
        inFlight = false;
      }
    }

    refreshAmbulanceTracking();
    const intervalId = window.setInterval(refreshAmbulanceTracking, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [selectedHospitalId, notifications]);

  function handleHospitalChange(event) {
    const id = event.target.value;
    setSelectedHospitalId(id);

    if (id) {
      localStorage.setItem(SELECTED_HOSPITAL_KEY, id);
    } else {
      localStorage.removeItem(SELECTED_HOSPITAL_KEY);
    }
  }

  const facilities = Array.isArray(selectedHospital?.facilities)
    ? selectedHospital.facilities.filter(
        (facility) => facility && String(facility) !== "0"
      )
    : [];

  const trackedAmbulances = notifications
    .map((notification) => ({
      notification,
      location: ambulanceLocations[Number(notification.emergency_id)],
    }))
    .filter(({ location }) =>
      location &&
      Number.isFinite(Number(location.latitude)) &&
      Number.isFinite(Number(location.longitude))
    );

  const mapPositions = useMemo(() => {
    const positions = trackedAmbulances.map(({ location }) => [
      Number(location.latitude),
      Number(location.longitude),
    ]);
    if (
      Number.isFinite(Number(selectedHospital?.latitude)) &&
      Number.isFinite(Number(selectedHospital?.longitude))
    ) {
      positions.push([
        Number(selectedHospital.latitude),
        Number(selectedHospital.longitude),
      ]);
    }
    return positions;
  }, [ambulanceLocations, notifications, selectedHospital]);

  return (
    <div className="app-shell">
      <header className="dash-header">
        <a className="brand" href="#top">LIFEGRID</a>
        <div className="dash-user">
          <span>Hospital</span>
          <button className="text-button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      <main id="top">
        <section className="page-intro">
          <p className="eyebrow">HOSPITAL / COORDINATION</p>
          <h1>Hospital dashboard</h1>
          <p>View your hospital details and incoming ambulance requests.</p>
        </section>

        {message && (
          <p className="form-message" role="status">
            {message}
          </p>
        )}

        <div className="feature-grid">
          <section className="panel request-panel">
            <p className="eyebrow">HOSPITAL PROFILE</p>
            <h2>Select your hospital</h2>

            <label htmlFor="hospital-select">Hospital</label>
            <select
              id="hospital-select"
              value={selectedHospitalId}
              onChange={handleHospitalChange}
              disabled={loadingHospitals || hospitals.length === 0}
            >
              <option value="">
                {loadingHospitals ? "Loading hospitals…" : "Choose a hospital"}
              </option>
              {hospitals.map((hospital) => (
                <option key={hospital.id} value={hospital.id}>
                  {hospital.name}
                </option>
              ))}
            </select>

            <button
              className="secondary-button"
              type="button"
              onClick={refreshHospitals}
              disabled={loadingHospitals}
            >
              {loadingHospitals ? "Refreshing…" : "Refresh hospital list"}
            </button>
          </section>

          <section className="panel">
            <p className="eyebrow">HOSPITAL DETAILS</p>
            <h2>{selectedHospital?.name || "Your hospital"}</h2>

            {!selectedHospital ? (
              <div className="empty-content">
                <h3>Select your hospital</h3>
                <p>Your hospital details will appear here.</p>
              </div>
            ) : (
              <div className="hospital-list">
                <article className="hospital-item">
                  <div>
                    <p>{selectedHospital.address || "Address not supplied"}</p>
                    <p>
                      {facilities.length
                        ? facilities.join(", ")
                        : "Facility details not supplied"}
                    </p>
                    <p>
                      {Number(selectedHospital.available_beds) > 0
                        ? `${selectedHospital.available_beds} listed beds`
                        : "Bed count not supplied"}
                    </p>
                    <p>
                      {selectedHospital.phone && selectedHospital.phone !== "0"
                        ? selectedHospital.phone
                        : "Phone number not supplied"}
                    </p>
                  </div>
                </article>
              </div>
            )}
          </section>

          <section className="panel" style={{ gridColumn: "1 / -1" }}>
            <p className="eyebrow">LIVE AMBULANCE TRACKER</p>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <h2 style={{ marginRight: "auto" }}>Ambulance locations</h2>
              <small>
                Auto-refresh: 5 seconds
                {locationRefreshTime
                  ? ` · Last checked ${locationRefreshTime.toLocaleTimeString()}`
                  : ""}
              </small>
            </div>

            {!selectedHospital ? (
              <div className="empty-content">
                <p>Select your hospital to view ambulance locations.</p>
              </div>
            ) : notifications.length === 0 ? (
              <div className="empty-content">
                <p>Ambulance locations will appear when this hospital receives an emergency.</p>
              </div>
            ) : (
              <>
                <div style={{ height: "390px", width: "100%", borderRadius: "12px", overflow: "hidden", marginTop: "12px" }}>
                  <MapContainer
                    center={MYSURU_CENTER}
                    zoom={12}
                    style={{ height: "100%", width: "100%" }}
                    scrollWheelZoom
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    {trackedAmbulances.map(({ notification }) => {
                      const route = ambulanceRoutes[Number(notification.emergency_id)];
                      const coordinates = route?.route?.geometry?.coordinates;

                      if (!Array.isArray(coordinates) || coordinates.length < 2) {
                        return null;
                      }

                      // Backend returns GeoJSON coordinates as [longitude, latitude].
                      const routePositions = coordinates
                        .map((point) => [Number(point[1]), Number(point[0])])
                        .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));

                      return routePositions.length >= 2 ? (
                        <Polyline
                          key={`route-${notification.emergency_id}`}
                          positions={routePositions}
                          pathOptions={{
                            color: "#16a34a",
                            weight: 5,
                            opacity: 0.85,
                          }}
                        >
                          <Popup>
                            <strong>Ambulance route to {selectedHospital.name}</strong>
                            <br />
                            Emergency ID: {notification.emergency_id}
                            <br />
                            Distance: {route.route.distance_km} km
                            <br />
                            Estimated arrival: {route.route.eta_minutes} minutes
                          </Popup>
                        </Polyline>
                      ) : null;
                    })}
                    <FitMapToPoints positions={mapPositions} />
                    {Number.isFinite(Number(selectedHospital.latitude)) &&
                      Number.isFinite(Number(selectedHospital.longitude)) && (
                        <CircleMarker
                          center={[Number(selectedHospital.latitude), Number(selectedHospital.longitude)]}
                          radius={10}
                          pathOptions={{ color: "#1769aa", fillColor: "#2196f3", fillOpacity: 0.9 }}
                        >
                          <Popup>
                            <strong>{selectedHospital.name}</strong>
                            <br />
                            Hospital destination
                          </Popup>
                        </CircleMarker>
                      )}
                    {trackedAmbulances.map(({ notification, location }) => (
                      <CircleMarker
                        key={notification.emergency_id}
                        center={[Number(location.latitude), Number(location.longitude)]}
                        radius={9}
                        pathOptions={{ color: "#b42318", fillColor: "#ef4444", fillOpacity: 0.95 }}
                      >
                        <Popup>
                          <strong>Ambulance</strong>
                          <br />
                          Emergency ID: {notification.emergency_id}
                          <br />
                          Coordinates: {Number(location.latitude).toFixed(6)}, {Number(location.longitude).toFixed(6)}
                          <br />
                          Updated: {location.recorded_at
                            ? new Date(location.recorded_at).toLocaleString()
                            : "Time unavailable"}
                        </Popup>
                      </CircleMarker>
                    ))}
                  </MapContainer>
                </div>

                <div className="hospital-list" style={{ marginTop: "14px" }}>
                  {notifications.map((notification) => {
                    const location = ambulanceLocations[Number(notification.emergency_id)];
                    const error = locationErrors[Number(notification.emergency_id)];
                    return (
                      <article className="hospital-item" key={`tracker-${notification.id}`}>
                        <div>
                          <h3>Emergency #{notification.emergency_id}</h3>
                          <p>
                            <strong>Journey status:</strong>{" "}
                            {pickupStatuses[Number(notification.emergency_id)]?.status ||
                              "Checking pickup status…"}
                          </p>
                          {!pickupStatuses[Number(notification.emergency_id)]?.pickedUp ? (
                            <p>Waiting for the ambulance driver to confirm patient pickup. The hospital route and ETA will appear after confirmation.</p>
                          ) : location ? (
                            <>
                              <p>Latitude: {Number(location.latitude).toFixed(6)}</p>
                              <p>Longitude: {Number(location.longitude).toFixed(6)}</p>
                              <small>
                                Last update: {location.recorded_at
                                  ? new Date(location.recorded_at).toLocaleString()
                                  : "Time unavailable"}
                              </small>
                              {ambulanceRoutes[Number(notification.emergency_id)] ? (
                                <>
                                  <p>
                                    <strong>Route distance:</strong>{" "}
                                    {Number(
                                      ambulanceRoutes[Number(notification.emergency_id)].route?.distance_km
                                    ).toFixed(2)} km
                                  </p>
                                  <p>
                                    <strong>Estimated arrival:</strong>{" "}
                                    {ambulanceRoutes[Number(notification.emergency_id)].route?.eta_minutes} minutes
                                  </p>
                                  <small>
                                    ETA method:{" "}
                                    {ambulanceRoutes[Number(notification.emergency_id)].route?.eta_method ||
                                      "Backend estimate"}
                                  </small>
                                  <p className="field-hint">
                                    {ambulanceRoutes[Number(notification.emergency_id)].eta_note ||
                                      "Estimated route; live traffic is not connected."}
                                  </p>
                                </>
                              ) : (
                                <p className="field-hint">
                                  {routeErrors[Number(notification.emergency_id)] ||
                                    "Calculating route and ETA to this hospital…"}
                                </p>
                              )}
                            </>
                          ) : (
                            <p>{error || "Waiting for the ambulance to send its first location…"}</p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section className="panel">
            <p className="eyebrow">INCOMING EMERGENCIES</p>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <h2 style={{ marginRight: "auto" }}>Ambulance notifications</h2>
              <button
                className="secondary-button"
                type="button"
                onClick={() => refreshNotifications()}
                disabled={!selectedHospitalId || loadingNotifications}
              >
                {loadingNotifications ? "Refreshing…" : "Refresh"}
              </button>
            </div>

            {!selectedHospital ? (
              <div className="empty-content">
                <h3>Choose your hospital first</h3>
                <p>Incoming requests for that hospital will appear here.</p>
              </div>
            ) : loadingNotifications ? (
              <div className="empty-content">
                <p>Loading notifications…</p>
              </div>
            ) : notifications.length === 0 ? (
              <div className="empty-content">
                <h3>No incoming cases</h3>
                <p>There are no notifications for {selectedHospital.name} yet.</p>
              </div>
            ) : (
              <div className="hospital-list">
                {notifications.map((notification) => (
                  <article className="hospital-item" key={notification.id}>
                    <div>
                      <h3>{notification.message || "Incoming emergency"}</h3>
                      <p>Emergency ID: {notification.emergency_id}</p>
                      <small>
                        {notification.status || "Incoming"}
                        {notification.created_at
                          ? ` · ${new Date(notification.created_at).toLocaleString()}`
                          : ""}
                      </small>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}