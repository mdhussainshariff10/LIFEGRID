
const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function request(path, options = {}) {
  const { headers, ...otherOptions } = options;
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...otherOptions,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
    });
  } catch {
    throw new Error(
      "Cannot connect to the backend. Check that the FastAPI server is running."
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const detail = data?.detail;

    const readableError = Array.isArray(detail)
      ? detail
          .map((issue) => {
            const field = issue.loc?.slice(1).join(".") || "Request";
            return `${field}: ${issue.msg}`;
          })
          .join("; ")
      : typeof detail === "string"
        ? detail
        : `Request failed with status ${response.status}`;

    throw new Error(readableError);
  }

  return data;
}

export const lifegridApi = {
  // ==========================================
  // GEOCODING
  // ==========================================

  geocodePickupAddress: (address) =>
    request("/api/geocode", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),

  // ==========================================
  // EMERGENCY MANAGEMENT
  // ==========================================

  registerEmergency: (details) =>
    request("/api/emergencies", {
      method: "POST",
      body: JSON.stringify(details),
    }),

  getEmergencies: () =>
    request("/api/emergencies"),

  // ==========================================
  // AMBULANCE LOCATION TRACKING
  // ==========================================

  saveAmbulanceLocation: (ambulanceId, location) =>
    request(
      `/api/ambulances/${encodeURIComponent(ambulanceId)}/location`,
      {
        method: "POST",
        body: JSON.stringify(location),
      }
    ),

  getAmbulanceLocation: (ambulanceId) =>
    request(
      `/api/ambulances/${encodeURIComponent(ambulanceId)}/location`
    ),

  getEmergencyAmbulanceLocation: (emergencyId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/ambulance-location`
    ),

  // ==========================================
  // PATIENT PICKUP CONFIRMATION
  // ==========================================

  confirmPatientPickup: (emergencyId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/confirm-pickup`,
      {
        method: "POST",
      }
    ),

  getEmergencyTrackingStatus: (emergencyId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/tracking-status`
    ),

  // ==========================================
  // HOSPITAL MANAGEMENT
  // ==========================================

  getHospitals: () =>
    request("/api/hospitals"),

  // ==========================================
  // HOSPITAL NOTIFICATIONS
  // ==========================================

  notifyHospital: (emergencyId, hospitalId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/notify/${Number(hospitalId)}`,
      {
        method: "POST",
      }
    ),

  getHospitalNotifications: (hospitalId) =>
    request(
      `/api/hospitals/${Number(hospitalId)}/notifications`
    ),

  updateHospitalNotification: (notificationId, status) =>
    request(
      `/api/hospital-notifications/${Number(notificationId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    ),

  // ==========================================
  // HOSPITAL RECOMMENDATION
  // ==========================================

  getRecommendation: (emergencyId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/recommendation`
    ),

  // ==========================================
  // ROUTING
  // ==========================================

  getRouteToPickup: (emergencyId) =>
    request(
      `/api/emergencies/${Number(emergencyId)}/route-to-pickup`
    ),

  getRouteToHospital: (
    emergencyId,
    hospitalId,
    afterPickup = false
  ) => {
    const query = afterPickup ? "?after_pickup=true" : "";

    return request(
      `/api/emergencies/${Number(emergencyId)}/route-to-hospital/${Number(hospitalId)}${query}`
    );
  },
};
