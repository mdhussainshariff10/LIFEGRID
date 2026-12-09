import { useState } from "react";
import MapView from "../components/MapView.jsx";

const facilityNeeded = {
  Trauma: "Trauma care",
  Cardiac: "Cardiac care",
  Stroke: "Stroke care",
  Maternity: "Maternity care",
};

function readRecords(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}

export default function AmbulanceDashboard({ user, onLogout }) {
  const [emergency, setEmergency] = useState("");
  const [otherFacility, setOtherFacility] = useState("");
  const [location, setLocation] = useState("");
  const [coordinates, setCoordinates] = useState(null);
  const [matches, setMatches] = useState(null);
  const [selectedHospital, setSelectedHospital] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [message, setMessage] = useState("");

  function captureLocation() {
    if (!navigator.geolocation) {
      setMessage("This browser does not support location capture.");
      return;
    }

    setMessage("Requesting location permission…");

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = {
          lat: coords.latitude,
          lon: coords.longitude,
        };

        setCoordinates(point);
        setLocation(`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`);
        setRouteInfo(null);
        setMessage("Ambulance location captured.");
      },
      () => {
        setMessage("Location was not shared. You can click the map to set a pickup point.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function findHospitals(event) {
    event.preventDefault();

    const requiredFacility =
      emergency === "Other"
        ? otherFacility.trim()
        : facilityNeeded[emergency];

    const hospitals = readRecords("lifegrid-hospitals");
    const found = hospitals.filter((hospital) =>
      hospital.facilities?.includes(requiredFacility)
    );

    setMatches(found);
    setSelectedHospital(null);
    setRouteInfo(null);
    setMessage(
      found.length
        ? `${found.length} matching hospital record${found.length === 1 ? "" : "s"} found.`
        : "No registered hospital records match this facility yet."
    );
  }

  async function planRoute(hospital) {
    if (!coordinates) {
      setMessage("Capture GPS or click the map to set the pickup point first.");
      return;
    }

    if (!hospital.coordinates) {
      setMessage("This hospital has no saved GPS coordinates.");
      return;
    }

    setRouteLoading(true);
    setMessage("");

    try {
      const origin = `${coordinates.lon},${coordinates.lat}`;
      const destination =
        `${hospital.coordinates.lon},${hospital.coordinates.lat}`;

      const url =
        `https://router.project-osrm.org/route/v1/driving/` +
        `${origin};${destination}?overview=full&geometries=geojson`;

      const response = await fetch(url);
      const result = await response.json();
      const route = result.routes?.[0];

      if (!response.ok || result.code !== "Ok" || !route) {
        throw new Error("No route was returned for these coordinates.");
      }

      setSelectedHospital(hospital);
      setRouteInfo({
        positions: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
        distanceKm: (route.distance / 1000).toFixed(1),
        etaMinutes: Math.ceil(route.duration / 60),
      });
      setMessage(`Route found to ${hospital.name}.`);
    } catch {
      setMessage(
        "Could not load the route. Check your internet connection and try again."
      );
    } finally {
      setRouteLoading(false);
    }
  }

  function notifyHospital(hospital) {
    const alerts = readRecords("lifegrid-alerts");

    alerts.unshift({
      id: crypto.randomUUID(),
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      emergency,
      location,
      coordinates,
      sender: user?.email || "Ambulance",
      status: "Incoming",
      createdAt: new Date().toISOString(),
    });

    localStorage.setItem("lifegrid-alerts", JSON.stringify(alerts));
    setMessage(`Incoming case sent to ${hospital.name}.`);
  }

  function chooseMapPickup(point) {
    setCoordinates(point);
    setLocation(`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`);
    setRouteInfo(null);
    setMessage("Pickup point selected on the map.");
  }

  return (
    <div className="app-shell">
      <header className="dash-header">
        <a className="brand" href="#top">LIFEGRID</a>
        <div className="dash-user">
          <span>Ambulance</span>
          <button className="text-button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      <main id="top">
        <section className="page-intro">
          <p className="eyebrow">AMBULANCE / DISPATCH</p>
          <h1>Emergency dashboard</h1>
          <p>Register an emergency and find hospitals with the required facilities.</p>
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
                onChange={(event) => {
                  setEmergency(event.target.value);
                  setMatches(null);
                  setRouteInfo(null);
                }}
                required
              >
                <option value="">Select a type</option>
                <option value="Trauma">Trauma</option>
                <option value="Cardiac">Cardiac</option>
                <option value="Stroke">Stroke</option>
                <option value="Maternity">Maternity</option>
                <option value="Other">Other</option>
              </select>

              {emergency === "Other" && (
                <>
                  <label htmlFor="other-facility">Required facility</label>
                  <input
                    id="other-facility"
                    value={otherFacility}
                    onChange={(event) => setOtherFacility(event.target.value)}
                    placeholder="Enter the facility needed"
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
                  setCoordinates(null);
                  setRouteInfo(null);
                }}
                placeholder="Type an address or landmark"
                required
              />

              <button
                className="secondary-button"
                type="button"
                onClick={captureLocation}
              >
                Capture ambulance GPS location
              </button>

              <button className="primary-button" type="submit">
                Find suitable hospitals
              </button>
            </form>

            {message && (
              <p className="form-message" role="status" aria-live="polite">
                {message}
              </p>
            )}
          </section>

          <section className="panel">
            <p className="eyebrow">HOSPITAL MATCHING</p>
            <h2>Recommended hospitals</h2>

            {matches === null ? (
              <div className="empty-content">
                <h3>No request searched yet</h3>
                <p>Enter the emergency details to search registered hospital facilities.</p>
              </div>
            ) : matches.length === 0 ? (
              <div className="empty-content">
                <h3>No matching hospital records</h3>
                <p>Add hospital facilities from the Hospital dashboard, then search again.</p>
              </div>
            ) : (
              <div className="hospital-list">
                {matches.map((hospital) => (
                  <article className="hospital-item" key={hospital.id}>
                    <div>
                      <h3>{hospital.name}</h3>
                      <p>{hospital.facilities.join(", ")}</p>
                    </div>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        className="secondary-button"
                        onClick={() => planRoute(hospital)}
                        disabled={routeLoading}
                      >
                        {routeLoading ? "Loading route…" : "Show route and ETA"}
                      </button>

                      {selectedHospital?.id === hospital.id && (
                        <button
                          className="secondary-button"
                          onClick={() => notifyHospital(hospital)}
                        >
                          Notify hospital
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <p className="eyebrow">MAP &amp; ROUTE</p>
            <h2>Ambulance route</h2>

            <MapView
              pickup={coordinates}
              destination={selectedHospital?.coordinates}
              routePositions={routeInfo?.positions}
              onPickLocation={chooseMapPickup}
            />

            {routeInfo && selectedHospital && (
              <p className="route-summary">
                {routeInfo.distanceKm} km · Estimated {routeInfo.etaMinutes} min
                to {selectedHospital.name}
              </p>
            )}

            {!routeInfo && (
              <p className="map-help">
                Capture GPS or click the map to set a pickup point.
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}