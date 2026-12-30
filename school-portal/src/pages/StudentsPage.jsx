import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request, sendJson } from "../lib/api.js";
 
// Administrators: add students, put them in classes, remove them
export default function StudentsPage() {
  const [students, setStudents] = useState(null);
  const [classes, setClasses] = useState([]);
  const [name, setName] = useState("");
  const [classId, setClassId] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
 
  async function load() {
    const [s, c] = await Promise.all([request("/api/students"), request("/api/classes")]);
    setStudents(s.students);
    setClasses(c.classes);
  }
 
  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const [s, c] = await Promise.all([request("/api/students"), request("/api/classes")]);
        if (!cancelled) {
          setStudents(s.students);
          setClasses(c.classes);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, []);
 
  async function handleAdd(event) {
    event.preventDefault();
    setFormError("");
    try {
      await request("/api/students", sendJson("POST", { name, classId }));
      setName("");
      setClassId("");
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  }
 
  // Move a student to another class (or take them out of their class)
  async function changeClass(student, newClassId) {
    try {
      setError("");
      if (newClassId === "") {
        await request("/api/classes/" + student.classId + "/students/" + student.id, { method: "DELETE" });
      } else {
        await request("/api/classes/" + newClassId + "/students", sendJson("POST", { studentId: student.id }));
      }
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handleDelete(student) {
    if (!window.confirm("Delete " + student.name + " and all their scores and attendance?")) return;
    try {
      setError("");
      await request("/api/students/" + student.id, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
 
  if (students === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>Students</h2>
      <p className="error">{error}</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Class (current term)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {students.map((student) => (
              <tr key={student.id}>
                <td>
                  <Link to={"/students/" + student.id + "/report"}>{student.name}</Link>
                </td>
                <td>
                  <select
                    aria-label={"Class of " + student.name}
                    value={student.classId ?? ""}
                    onChange={(event) => changeClass(student, event.target.value)}
                  >
                    <option value="">No class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button className="link-button" onClick={() => handleDelete(student)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
 
      <h2 className="section-gap">Add a student</h2>
      <form onSubmit={handleAdd}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="new-name">Full name</label>
            <input id="new-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="new-class">Class</label>
            <select id="new-class" value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">No class yet</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="submit" className="button solid">
          Add student
        </button>
        <p className="error">{formError}</p>
      </form>
    </main>
  );
}