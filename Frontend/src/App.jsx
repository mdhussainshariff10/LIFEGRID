import { useState } from "react";
import RoleSelection from "./pages/RoleSelection.jsx";
import AmbulanceDashboard from "./pages/AmbulanceDashboard.jsx";
import HospitalDashboard from "./pages/HospitalDashboard.jsx";

export default function App() {
  const [session, setSession] = useState(null);

  if (!session) {
    return <RoleSelection onContinue={setSession} />;
  }

  if (session.role === "ambulance") {
    return (
      <AmbulanceDashboard
        user={session}
        onLogout={() => setSession(null)}
      />
    );
  }

  return <HospitalDashboard onLogout={() => setSession(null)} />;
}