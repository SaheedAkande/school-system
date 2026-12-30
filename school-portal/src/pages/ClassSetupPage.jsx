import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSchool } from "../context/SchoolContext.jsx";
import { request, sendJson } from "../lib/api.js";
 
// Administrators: who is in a class, and which teacher teaches which subject to it
export default function ClassSetupPage() {
  const { id } = useParams();
  const { subjects } = useSchool();
  const [info, setInfo] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [pickStudent, setPickStudent] = useState("");
  const [pick, setPick] = useState({ teacherId: "", subjectId: "" });
  const [error, setError] = useState("");
 
  async function fetchAll() {
    const [cls, a, users, all] = await Promise.all([
      request("/api/classes/" + id),
      request("/api/classes/" + id + "/teachers"),
      request("/api/users"),
      request("/api/students")
    ]);
    return {
      info: cls,
      assignments: a.assignments,
      teachers: users.users.filter((u) => u.role === "teacher" && u.isActive),
      students: all.students
    };
  }
 
  function apply(data) {
    setInfo(data.info);
    setAssignments(data.assignments);
    setTeachers(data.teachers);
    setStudents(data.students);
  }
 
  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const data = await fetchAll();
        if (!cancelled) apply(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, [id]);
 
  async function run(action) {
    try {
      setError("");
      await action();
      apply(await fetchAll());
    } catch (err) {
      setError(err.message);
    }
  }
 
  if (info === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  const members = new Set(info.students.map((s) => s.id));
  const candidates = students.filter((s) => !members.has(s.id));
 
  return (
    <main className="container">
      <p>
        <Link to="/setup">Back to setup</Link>
      </p>
      <h2>{info.class.name}</h2>
      <p className="error">{error}</p>
 
      <h3>Pupils in {info.term.name}</h3>
      <div className="card">
        <ul>
          {info.students.length === 0 && <li className="note">Nobody yet.</li>}
          {info.students.map((s) => (
            <li key={s.id}>
              {s.name}{" "}
              <button
                className="link-button"
                onClick={() => run(() => request("/api/classes/" + id + "/students/" + s.id, { method: "DELETE" }))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await request("/api/classes/" + id + "/students", sendJson("POST", { studentId: pickStudent }));
              setPickStudent("");
            });
          }}
        >
          <select aria-label="Student to add" value={pickStudent} onChange={(event) => setPickStudent(event.target.value)}>
            <option value="">Add a pupil...</option>
            {candidates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.className ? " (now in " + s.className + ")" : ""}
              </option>
            ))}
          </select>
          <button type="submit" className="button small solid">
            Add to class
          </button>
        </form>
      </div>
 
      <h3>Who teaches what</h3>
      <div className="card">
        <ul>
          {assignments.length === 0 && <li className="note">Nobody assigned yet.</li>}
          {assignments.map((a) => (
            <li key={a.teacherId + a.subjectId}>
              {a.teacherName}: {a.subjectName}{" "}
              <button
                className="link-button"
                onClick={() =>
                  run(() => request("/api/classes/" + id + "/teachers/" + a.teacherId + "/" + a.subjectId, { method: "DELETE" }))
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await request("/api/classes/" + id + "/teachers", sendJson("POST", pick));
              setPick({ teacherId: "", subjectId: "" });
            });
          }}
        >
          <select aria-label="Teacher" value={pick.teacherId} onChange={(event) => setPick({ ...pick, teacherId: event.target.value })}>
            <option value="">Teacher...</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select aria-label="Subject" value={pick.subjectId} onChange={(event) => setPick({ ...pick, subjectId: event.target.value })}>
            <option value="">Subject...</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button type="submit" className="button small solid">
            Assign
          </button>
        </form>
      </div>
    </main>
  );
}