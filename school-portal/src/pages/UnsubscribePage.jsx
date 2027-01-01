import { useState } from "react";
import { request, sendJson } from "../lib/api.js";
 
// Opened from the link at the bottom of an email. Nobody is signed in:
// the signed link itself is the proof that this person asked.
export default function UnsubscribePage() {
  const query = new URLSearchParams(window.location.search);
  const body = { userId: query.get("u"), channel: query.get("c"), token: query.get("t") };
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
 
  async function handleClick() {
    try {
      setError("");
      await request("/api/notifications/unsubscribe", sendJson("POST", body));
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="login-wrap">
      <div className="card login-card">
        <h2>Stop these emails</h2>
        {done ? (
          <p>Done. You will not get these emails any more. You can turn them back on any time under Settings after signing in.</p>
        ) : (
          <>
            <p>Press the button to stop getting emails from your school.</p>
            <button className="button solid" onClick={handleClick}>
              Stop these emails
            </button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}