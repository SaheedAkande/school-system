import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

// The school code is not a secret, so it is fine to remember it in this browser
function readSavedSchool() {
  try {
    return localStorage.getItem("school-code") ?? "";
  } catch {
    return "";
  }
}

function saveSchool(code) {
  try {
    localStorage.setItem("school-code", code);
  } catch {
    // storage may be blocked. Nothing breaks if we cannot remember it.
  }
}

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const [school, setSchool] = useState(readSavedSchool);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) {
    return <p className="container">Loading...</p>;
  }

  // Already signed in? Go straight to the dashboard.
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(school.trim(), email, password);
      saveSchool(school.trim().toLowerCase());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="login-wrap">
      <form className="card login-card" onSubmit={handleSubmit}>
        <h2>Sign in</h2>

        <div className="field">
          <label htmlFor="school">School code</label>
          <input
            id="school"
            autoComplete="organization"
            autoCapitalize="none"
            value={school}
            onChange={(event) => setSchool(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>

        {error && <p className="error">{error}</p>}

        <button type="submit" className="button solid" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}