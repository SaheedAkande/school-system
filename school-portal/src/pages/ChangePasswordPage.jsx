import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
 
export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
 
  async function handleSubmit(event) {
    event.preventDefault();
    setDone(false);
 
    if (next !== confirm) {
      setError("The two new passwords do not match.");
      return;
    }
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setError("");
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="login-wrap">
      <form className="card login-card" onSubmit={handleSubmit}>
        <h2>Change your password</h2>
 
        {user.mustChangePassword && (
          <p className="note">
            Your account was created with a temporary password. Choose your own to continue.
          </p>
        )}
 
        <div className="field">
          <label htmlFor="current">Current password</label>
          <input
            id="current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </div>
 
        <div className="field">
          <label htmlFor="next">New password (at least 10 characters)</label>
          <input
            id="next"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
        </div>
 
        <div className="field">
          <label htmlFor="confirm">Repeat the new password</label>
          <input
            id="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </div>
 
        {error && <p className="error">{error}</p>}
        {done && <p className="note">Password changed.</p>}
 
        <button type="submit" className="button solid">
          Change password
        </button>
 
        {!user.mustChangePassword && <Link to="/dashboard">Back to the dashboard</Link>}
        <button type="button" className="link-button" onClick={logout}>
          Log out
        </button>
      </form>
    </main>
  );
}