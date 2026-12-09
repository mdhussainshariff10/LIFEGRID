import { useState } from "react";

export default function RoleSelection({ onContinue }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("ambulance");

  function handleSubmit(event) {
    event.preventDefault();
    onContinue({ email, role });
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand-panel">
          <a className="login-brand" href="#" aria-label="LIFEGRID">
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <rect x="1" y="1" width="42" height="42" rx="12" fill="#6b5ae8" />
              <path
                d="M11 33V24H21V15H32V10"
                fill="none"
                stroke="#f7f5ff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="11" cy="33" r="2.5" fill="#b9f2d5" />
              <circle cx="32" cy="10" r="4" fill="#ff9479" />
            </svg>
            <span><b>LIFE</b><strong>GRID</strong></span>
          </a>

          <div className="brand-message">
            <p className="login-eyebrow">AMBULANCE ROUTING</p>
            <h1>Getting the right care starts with the right route.</h1>
            <p>
              Select your workspace to continue to LIFEGRID.
            </p>
          </div>

          <div className="brand-footer">PHASE I PROJECT</div>
        </div>

        <div className="login-form-panel">
          <p className="login-eyebrow">WELCOME</p>
          <h2>Sign in to LIFEGRID</h2>
          <p className="login-description">
            Enter your details and choose your workspace.
          </p>

          <form onSubmit={handleSubmit}>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />

            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />

            <fieldset className="role-picker">
              <legend>Choose your workspace</legend>

              <label className={role === "ambulance" ? "role-option selected" : "role-option"}>
                <input
                  type="radio"
                  name="role"
                  value="ambulance"
                  checked={role === "ambulance"}
                  onChange={() => setRole("ambulance")}
                />
                <span>
                  <strong>Ambulance</strong>
                  <small>Register emergencies and plan routes</small>
                </span>
              </label>

              <label className={role === "hospital" ? "role-option selected" : "role-option"}>
                <input
                  type="radio"
                  name="role"
                  value="hospital"
                  checked={role === "hospital"}
                  onChange={() => setRole("hospital")}
                />
                <span>
                  <strong>Hospital</strong>
                  <small>Manage facilities and incoming cases</small>
                </span>
              </label>
            </fieldset>

            <button className="login-button" type="submit">
              Continue
              <span aria-hidden="true">→</span>
            </button>
          </form>

          <p className="login-note">
            Sign-in details are for the interface flow only; account verification is not connected yet.
          </p>
        </div>
      </section>
    </main>
  );
}