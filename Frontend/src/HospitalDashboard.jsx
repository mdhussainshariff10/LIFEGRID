import { useEffect, useState } from "react";
import { lifegridApi } from "../api";

const SELECTED_HOSPITAL_KEY = "lifegrid-selected-hospital-id";

export default function HospitalDashboard({ onLogout }) {
  const [hospitals, setHospitals] = useState([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState(
    () => localStorage.getItem(SELECTED_HOSPITAL_KEY) || ""
  );
  const [notifications, setNotifications] = useState([]);
  const [loadingHospitals, setLoadingHospitals] = useState(true);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [updatingNotificationId, setUpdatingNotificationId] = useState(null);
  const [message, setMessage] = useState("");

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

      const selectionExists = list.some(
        (hospital) => String(hospital.id) === String(selectedHospitalId)
      );

      if (selectedHospitalId && !selectionExists) {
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

  function handleHospitalChange(event) {
    const id = event.target.value;
    setSelectedHospitalId(id);

    if (id) {
      localStorage.setItem(SELECTED_HOSPITAL_KEY, id);
    } else {
      localStorage.removeItem(SELECTED_HOSPITAL_KEY);
    }
  }

  async function acknowledgeNotification(notificationId) {
    setUpdatingNotificationId(notificationId);
    setMessage("");

    try {
      await lifegridApi.updateHospitalNotification(
        notificationId,
        "Acknowledged"
      );
      await refreshNotifications(selectedHospitalId);
      setMessage("Notification acknowledged.");
    } catch (error) {
      setMessage(error.message || "Could not acknowledge the notification.");
    } finally {
      setUpdatingNotificationId(null);
    }
  }

  const facilities = Array.isArray(selectedHospital?.facilities)
    ? selectedHospital.facilities.filter(
        (facility) => facility && String(facility) !== "0"
      )
    : [];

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
                {notifications.map((notification) => {
                  const acknowledged =
                    String(notification.status).toLowerCase() === "acknowledged";

                  return (
                    <article className="hospital-item" key={notification.id}>
                      <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                        <h3>{notification.message || "Incoming emergency"}</h3>
                        <p>Emergency ID: {notification.emergency_id}</p>
                        <small>
                          {notification.status || "Pending"}
                          {notification.created_at
                            ? ` · ${new Date(notification.created_at).toLocaleString()}`
                            : ""}
                        </small>

                        <div style={{ marginTop: "10px" }}>
                          <button
                            className="secondary-button"
                            type="button"
                            style={{ display: "inline-block" }}
                            onClick={() =>
                              acknowledgeNotification(notification.id)
                            }
                            disabled={
                              acknowledged ||
                              updatingNotificationId === notification.id
                            }
                          >
                            {acknowledged
                              ? "Acknowledged"
                              : updatingNotificationId === notification.id
                                ? "Updating…"
                                : "Acknowledge"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}