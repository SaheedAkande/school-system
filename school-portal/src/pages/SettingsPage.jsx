import { useEffect, useState } from "react";
import { request, sendJson } from "../lib/api.js";
 
// Each person chooses how the school may contact them
export default function SettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [email, setEmail] = useState({ address: "", enabled: true });
  const [phone, setPhone] = useState("");
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
 
  function show(data) {
    setEmail(data.email);
    setPhone(data.sms.phone ?? "");
    setSmsEnabled(data.sms.enabled);
  }
 
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await request("/api/notifications/me");
        if (!cancelled) {
          show(data);
          setLoaded(true);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);
 
  async function handleSave(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const data = await request(
        "/api/notifications/me",
        sendJson("PUT", {
          phone: phone.trim() === "" ? null : phone.trim(),
          smsEnabled: phone.trim() === "" ? false : smsEnabled,
          emailEnabled: email.enabled
        })
      );
      show(data);
      setMessage("Saved.");
    } catch (err) {
      setError(err.message);
    }
  }
 
  if (!loaded) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>How the school contacts you</h2>
      <form onSubmit={handleSave} className="card">
        <h3>Email</h3>
        <p className="note">Messages go to {email.address}.</p>
        <label className="check">
          <input type="checkbox" checked={email.enabled} onChange={(e) => setEmail({ ...email, enabled: e.target.checked })} />{" "}
          Send me emails (fee reminders, receipts, news, live class reminders)
        </label>
 
        <h3>Text messages</h3>
        <div className="field term-select">
          <label htmlFor="phone">Phone number, with the country code</label>
          <input id="phone" inputMode="tel" placeholder="+14155550123" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <label className="check">
          <input type="checkbox" checked={smsEnabled} onChange={(e) => setSmsEnabled(e.target.checked)} /> Yes, send me text messages
          too
        </label>
        <p className="note">Text messages stay off unless you turn them on. Leaving the number empty turns them off.</p>
 
        <button type="submit" className="button solid">
          Save
        </button>
        {message && <span className="saved"> {message}</span>}
        <p className="error">{error}</p>
      </form>
    </main>
  );
}