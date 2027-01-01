
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { request, sendJson } from "../lib/api.js";

const AUDIENCES = [
  ["everyone", "Everyone"],
  ["staff", "Staff"],
  ["parents", "Parents"],
  ["students", "Students"]
];

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ title: "", body: "", audience: "everyone", sendEmail: false });
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [sentNote, setSentNote] = useState("");

  const canPost = user.role === "admin" || user.role === "teacher";

  async function load() {
    const data = await request("/api/announcements");
    setItems(data.announcements);
  }

  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const data = await request("/api/announcements");
        if (!cancelled) setItems(data.announcements);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    setSentNote("");
    try {
      const result = await request("/api/announcements", sendJson("POST", form));

      setSentNote(
        result.notified
          ? "Posted. " + result.notified.queued + " messages are on their way (" + result.notified.notSubscribed + " people have turned them off)."
          : "Posted."
      );

      setForm({ title: "", body: "", audience: "everyone", sendEmail: false });
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function handleDelete(id) {
    try {
      setError("");
      await request("/api/announcements/" + id, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (items === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;

  return (
    <main className="container">
      <h2>News and notices</h2>
      <p className="error">{error}</p>

      {items.length === 0 && <p className="note">Nothing here yet.</p>}
      {items.map((item) => (
        <div className="card" key={item.id}>
          <strong>{item.title}</strong>
          <p className="note">
            {new Date(item.createdAt).toLocaleDateString()}
            {item.authorName ? " - " + item.authorName : ""}
            {canPost ? " - for " + item.audience : ""}
          </p>
          {/* Shown as plain text. React never treats it as HTML. */}
          <p className="pre">{item.body}</p>
          {(user.role === "admin" || item.authorId === user.id) && (
            <button className="link-button" onClick={() => handleDelete(item.id)}>
              Delete
            </button>
          )}
        </div>
      ))}

      {canPost && (
        <>
          <h2 className="section-gap">Post a notice</h2>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="title">Title</label>
                <input id="title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="audience">For</label>
                <select id="audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
                  {AUDIENCES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="body">Message</label>
              <textarea id="body" rows="4" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </div>

            <label className="check">
              <input type="checkbox" checked={form.sendEmail} onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })} />{" "}
              Also send this by email (and by text, to people who asked for texts)
            </label>

            <button type="submit" className="button solid">
              Post
            </button>
            {sentNote && <span className="saved"> {sentNote}</span>}
            <p className="error">{formError}</p>
          </form>
        </>
      )}
    </main>
  );
}
