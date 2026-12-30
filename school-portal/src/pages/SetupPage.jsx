import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSchool } from "../context/SchoolContext.jsx";
import { request, sendJson } from "../lib/api.js";
 
// Administrators: the school's subjects, terms and classes
export default function SetupPage() {
  const { subjects, terms, reload } = useSchool();
  const [classes, setClasses] = useState([]);
  const [subjectName, setSubjectName] = useState("");
  const [className, setClassName] = useState("");
  const [term, setTerm] = useState({ name: "", startDate: "", endDate: "" });
  const [error, setError] = useState("");
 
  async function loadClasses() {
    const data = await request("/api/classes");
    setClasses(data.classes);
  }
 
  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const data = await request("/api/classes");
        if (!cancelled) setClasses(data.classes);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, []);
 
  // One helper for every button on this page: do it, refresh, show any problem
  async function run(action) {
    try {
      setError("");
      await action();
      await reload();
      await loadClasses();
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="container">
      <h2>School setup</h2>
      <p className="error">{error}</p>
 
      <h3>Subjects</h3>
      <div className="card">
        <ul>
          {subjects.map((subject) => (
            <li key={subject.id}>
              {subject.name}{" "}
              <button
                className="link-button"
                onClick={() => run(() => request("/api/subjects/" + subject.id, { method: "DELETE" }))}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await request("/api/subjects", sendJson("POST", { name: subjectName }));
              setSubjectName("");
            });
          }}
        >
          <input
            aria-label="New subject"
            placeholder="New subject"
            value={subjectName}
            onChange={(event) => setSubjectName(event.target.value)}
          />
          <button type="submit" className="button small solid">
            Add subject
          </button>
        </form>
      </div>
 
      <h3>Terms</h3>
      <div className="card">
        <ul>
          {terms.map((t) => (
            <li key={t.id}>
              {t.name}
              {t.startDate ? " (" + t.startDate + " to " + t.endDate + ")" : ""}{" "}
              {t.isCurrent ? (
                <span className="badge">Current</span>
              ) : (
                <button
                  className="link-button"
                  onClick={() => run(() => request("/api/terms/" + t.id + "/current", { method: "POST" }))}
                >
                  Make current
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const body = { name: term.name };
              if (term.startDate && term.endDate) {
                body.startDate = term.startDate;
                body.endDate = term.endDate;
              }
              await request("/api/terms", sendJson("POST", body));
              setTerm({ name: "", startDate: "", endDate: "" });
            });
          }}
        >
          <input
            aria-label="New term name"
            placeholder="New term name"
            value={term.name}
            onChange={(event) => setTerm({ ...term, name: event.target.value })}
          />
          <input
            aria-label="Start date"
            type="date"
            value={term.startDate}
            onChange={(event) => setTerm({ ...term, startDate: event.target.value })}
          />
          <input
            aria-label="End date"
            type="date"
            value={term.endDate}
            onChange={(event) => setTerm({ ...term, endDate: event.target.value })}
          />
          <button type="submit" className="button small solid">
            Add term
          </button>
        </form>
      </div>
 
      <h3>Classes</h3>
      <div className="card">
        <ul>
          {classes.map((c) => (
            <li key={c.id}>
              {c.name} <Link to={"/setup/classes/" + c.id}>Manage</Link>{" "}
              <button
                className="link-button"
                onClick={() => run(() => request("/api/classes/" + c.id, { method: "DELETE" }))}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await request("/api/classes", sendJson("POST", { name: className }));
              setClassName("");
            });
          }}
        >
          <input
            aria-label="New class"
            placeholder="New class, for example Grade 7A"
            value={className}
            onChange={(event) => setClassName(event.target.value)}
          />
          <button type="submit" className="button small solid">
            Add class
          </button>
        </form>
      </div>
    </main>
  );
}