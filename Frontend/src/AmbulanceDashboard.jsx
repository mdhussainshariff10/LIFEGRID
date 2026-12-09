import { useState } from "react";

const readRecords = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
};

const facilityNeeded = {
  Trauma: "Trauma care",
  Cardiac: "Cardiac care",
  Stroke: "Stroke care",
  Maternity: "Maternity care",
};

export default function AmbulanceDashboard({ user, onLogout }) {
  const [emergency, setEmergency] = useState("");
  const [otherFacility, setOtherFacility] = useState("");
  const [location, setLocation] = useState("");
  const [coordinates, setCoordinates] = useState(null);
  const [matches, setMatches] = useState(null);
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
        setMessage("Ambulance location captured.");
      },
      () => setMessage("Location was not shared. You can type a pickup location."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function findHospitals(event) {
    event.preventDefault();

    const required = emergency === "Other"
      ? otherFacility.trim()
      : facilityNeeded[emergency];

    const hospitals = readRecords("lifegrid-hospitals");
    const found = hospitals.filter((hospital) =>
      hospital.facilities.includes(required)
    );

    setMatches(found);
    setMessage(
      found.length
        ? `${found.length} hospital record${found.length === 1 ? "" : "s"} match the required facility.`
        : "No registered hospital records match this request yet."
    );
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
      sender: user.email,
      status: "Incoming",
      createdAt: new Date().toISOString(),
    });

    localStorage.setItem("lifegrid-alerts", JSON.stringify(alerts));
    setMessage(`Incoming case sent to ${hospital.name}.`);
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

              {coordinates && (
                <p className="field-hint">
                  Coordinates: {coordinates.lat.toFixed(5)}, {coordinates.lon.toFixed(5)}
                </p>
              )}

              <button className="primary-button" type="submit">
                Find suitable hospitals
              </button>
            </form>

            {message && <p className="form-message" role="status">{message}</p>}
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
                    <button
                      className="secondary-button"
                      onClick={() => notifyHospital(hospital)}
                    >
                      Notify hospital
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel route-placeholder">
            <p className="eyebrow">MAP &amp; ROUTE</p>
            <h2>Ambulance route</h2>
            <div className="empty-content">
              <h3>{coordinates ? "Location captured" : "Waiting for pickup location"}</h3>
              <p>
                Interactive map, route and ETA are the next build step.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}