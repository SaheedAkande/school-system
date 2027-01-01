import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { request, sendJson } from "../lib/api.js";
 
// Live classes: see what is coming, join when the room is open, and (for teachers) schedule
export default function LiveClassesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [classes, setClasses] = useState([]);
  const [form, setForm] = useState({ classId: "", title: "", startsAt: "", durationMinutes: "45" });
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
 
  const isStaff = user.role === "admin" || user.role === "teacher";
 
  async function fetchList() {
    return (await request("/api/live-classes")).liveClasses;
  }
 
  useEffect(() => {
    let cancelled = false;
 
    async function load() {
      try {
        const list = await fetchList();
        if (!cancelled) setItems(list);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    async function loadClasses() {
      if (!isStaff) return;
      try {
        const data = await request("/api/classes");
        if (!cancelled) setClasses(data.classes);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    load();
    loadClasses();
    // "Can I join now?" changes as time passes, so look again every 30 seconds
    const timer = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isStaff]);
 
  async function handleJoin(id) {
    try {
      setError("");
      const { url } = await request("/api/live-classes/" + id + "/join");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handleCancel(id) {
    if (!window.confirm("Cancel this live class?")) return;
    try {
      setError("");
      await request("/api/live-classes/" + id + "/cancel", { method: "POST" });
      setItems(await fetchList());
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handleSchedule(event) {
    event.preventDefault();
    setFormError("");
    if (form.startsAt === "") {
      setFormError("Choose when it starts.");
      return;
    }
    try {
      await request(
        "/api/live-classes",
        sendJson("POST", {
          classId: form.classId,
          title: form.title,
          // The box gives the time on THIS computer. Sending it as an exact moment (UTC)
          // means everyone, everywhere, agrees on when it starts.
          startsAt: new Date(form.startsAt).toISOString(),
          durationMinutes: Number(form.durationMinutes)
        })
      );
      setForm({ ...form, title: "" });
      setItems(await fetchList());
    } catch (err) {
      setFormError(err.message);
    }
  }
 
  if (items === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>Live classes</h2>
      <p className="error">{error}</p>
      {items.length === 0 && <p className="note">No live classes coming up.</p>}
 
      {items.map((live) => (
        <div className="card" key={live.id}>
          <strong>{live.title}</strong>
          <p className="note">
            {live.className} - {live.teacherName}
          </p>
          <p>
            {new Date(live.startsAt).toLocaleString()} for {live.durationMinutes} minutes
          </p>
          {live.status === "cancelled" ? (
            <p className="fail">Cancelled</p>
          ) : live.canJoinNow ? (
            <button className="button solid" onClick={() => handleJoin(live.id)}>
              Join now
            </button>
          ) : (
            <p className="note">The room opens at {new Date(live.opensAt).toLocaleTimeString()}.</p>
          )}
          {isStaff && live.status === "scheduled" && (
            <button className="link-button" onClick={() => handleCancel(live.id)}>
              Cancel this class
            </button>
          )}
        </div>
      ))}
 
      {isStaff && (
        <form onSubmit={handleSchedule} className="card section-gap">
          <h3>Schedule a live class</h3>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="live-class">Class</label>
              <select id="live-class" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">Choose a class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="live-title">Title</label>
              <input id="live-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="live-start">Starts</label>
              <input id="live-start" type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="live-length">Minutes</label>
              <input id="live-length" inputMode="numeric" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="button solid">
            Schedule
          </button>
          <p className="error">{formError}</p>
        </form>
      )}
    </main>
  );
}