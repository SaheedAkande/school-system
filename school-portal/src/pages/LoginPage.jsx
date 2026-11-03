import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { ROLES } from "../lib/roles.js";

export default function LoginPage() {
  const { user, login } = useAuth();
  const [name, setName] = useState("");
  const [role, setRole] = useState("teacher");
  const [error, setError] = useState("");

  // Already signed in? Go straight to the dashboard.
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (name.trim() === "") {
      setError("Please enter your name.");
      return;
    }
    login(name, role);
  }

  return (
<main className="login-wrap">
<form className="card login-card" onSubmit={handleSubmit}>
<h2>Sign in to My School</h2>
<p className="note">
          Demo only: choose a role to explore each portal. Real sign-in comes in Volume 6.
</p>

<div className="field">
<label htmlFor="name">Your name</label>
<input id="name" value={name} onChange={(event) => setName(event.target.value)} />
</div>

<div className="field">
<label htmlFor="role">Role</label>
<select id="role" value={role} onChange={(event) => setRole(event.target.value)}>
            {ROLES.map((r) => (
<option key={r.value} value={r.value}>
                {r.label}
</option>
            ))}
</select>
</div>

        {error &&<p className="error">{error}</p>}

<button type="submit" className="button solid">
          Sign in
</button>
</form>
</main>
  );
}
