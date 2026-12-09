import { useState } from "react";

const facilityOptions = [
  "Trauma care",
  "Cardiac care",
  "Stroke care",
  "Maternity care",
  "ICU",
];

function readRecords(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}

export default function HospitalDashboard({ onLogout }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [facilities, setFacilities] = useState([]);
  const [coordinates, setCoordinates] = useState(null);
  const [hospitals, setHospitals] = useState(() => readRecords("lifegrid-hospitals"));
  const [alerts, setAlerts] = useState(() => readRecords("lifegrid-alerts"));
  const [message, setMessage] = useState("");

  function captureLocation() {
    if (!navigator.geolocation) {
      setMessage("This browser does not support location capture.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setCoordinates({ lat: coords.latitude, lon: coords.longitude });
        setMessage("Hospital location captured.");
      },
      () => setMessage("Location was not shared. Try again or enter coordinates later."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function toggleFacility(facility) {
    setFacilities((current) =>
      current.includes(facility)
        ? current.filter((item) => item !== facility)
        : [...current, facility]
    );
  }

  function saveHospital(event) {
    event.preventDefault();

    if (!coordinates) {
      setMessage("Capture this hospital’s location before saving.");
      return;
    }

    const record = {
      id: crypto.randomUUID(),
      name: name.trim(),
      address: address.trim(),
      facilities,
      coordinates,
    };

    const updated = [...hospitals, record];
    localStorage.setItem("lifegrid-hospitals", JSON.stringify(updated));
    setHospitals(updated);
    setName("");
    setAddress("");
    setFacilities([]);
    setCoordinates(null);
    setMessage("Hospital record saved in this browser.");
  }

  function acknowledge(alertId) {
    const updated = alerts.map((alert) =>
      alert.id === alertId ? { ...alert, status: "Acknowledged" } : alert
    );

    localStorage.setItem("lifegrid-alerts", JSON.stringify(updated));
    setAlerts(updated);
  }

  return (
    <div className="app-shell">
      <header className="dash-header">
        <a className="brand" href="#top">LIFEGRID</a>
        <div className="dash-user">
          <span>Hospital</span>
          <button className="text-button" onClick={onLogout}>Sign out</button>
        </div>
      </header>

      <main id="top">
        <section className="page-intro">
          <p className="eyebrow">HOSPITAL / COORDINATION</p>
          <h1>Hospital dashboard</h1>
          <p>Register facility information and review incoming ambulance requests.</p>
        </section>

        <div className="feature-grid">
          <section className="panel request-panel">
            <p className="eyebrow">HOSPITAL PROFILE</p>
            <h2>Register this hospital</h2>

            <form onSubmit={saveHospital}>
              <label htmlFor="hospital-name">Hospital name</label>
              <input
                id="hospital-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Enter hospital name"
                required
              />

              <label htmlFor="hospital-address">Address</label>
              <input
                id="hospital-address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Enter address or landmark"
              />

              <span className="form-label">Facilities available</span>
              <div className="facility-checks">
                {facilityOptions.map((facility) => (
                  <label key={facility}>
                    <input
                      type="checkbox"
                      checked={facilities.includes(facility)}
                      onChange={() => toggleFacility(facility)}
                    />
                    {facility}
                  </label>
                ))}
              </div>

              <button className="secondary-button" type="button" onClick={captureLocation}>
                Capture hospital GPS location
              </button>

              {coordinates && (
                <p className="field-hint">
                  Coordinates: {coordinates.lat.toFixed(5)}, {coordinates.lon.toFixed(5)}
                </p>
              )}

              <button className="primary-button" type="submit" disabled={!facilities.length}>
                Save hospital record
              </button>
            </form>

            {message && <p className="form-message" role="status">{message}</p>}
          </section>

          <section className="panel">
            <p className="eyebrow">REGISTERED FACILITIES</p>
            <h2>Hospital records</h2>

            {hospitals.length === 0 ? (
              <div className="empty-content">
                <h3>No hospital records yet</h3>
                <p>Complete the profile form to make this hospital available for matching.</p>
              </div>
            ) : (
              <div className="hospital-list">
                {hospitals.map((hospital) => (
                  <article className="hospital-item" key={hospital.id}>
                    <div>
                      <h3>{hospital.name}</h3>
                      <p>{hospital.facilities.join(", ")}</p>
                      <small>{hospital.address}</small>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <p className="eyebrow">INCOMING EMERGENCIES</p>
            <h2>Ambulance notifications</h2>

            {alerts.length === 0 ? (
              <div className="empty-content">
                <h3>No incoming cases</h3>
                <p>Ambulance notifications will appear here when a hospital is selected.</p>
              </div>
            ) : (
              <div className="hospital-list">
                {alerts.map((alert) => (
                  <article className="hospital-item" key={alert.id}>
                    <div>
                      <h3>{alert.emergency} request</h3>
                      <p>Pickup: {alert.location}</p>
                      <small>For {alert.hospitalName} · {alert.status}</small>
                    </div>
                    {alert.status !== "Acknowledged" && (
                      <button
                        className="secondary-button"
                        onClick={() => acknowledge(alert.id)}
                      >
                        Acknowledge
                      </button>
                    )}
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