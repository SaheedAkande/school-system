import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import ClassTabs from "../components/ClassTabs.jsx";
import { request, sendJson } from "../lib/api.js";
 
const STATUSES = ["present", "absent", "late", "excused"];
 
// Today's date as text like 2026-10-14, in the computer's own time zone
function today() {
  return new Date().toLocaleDateString("en-CA");
}
 
export default function AttendancePage() {
  const { id } = useParams();
  const [date, setDate] = useState(today());
  const [className, setClassName] = useState("");
  const [students, setStudents] = useState(null);
  const [marks, setMarks] = useState({}); // studentId -> status
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
 
  useEffect(() => {
    let cancelled = false;
    setStudents(null);
    setMessage("");
 
    async function load() {
      try {
        const data = await request("/api/classes/" + id + "/attendance?date=" + date);
        if (cancelled) return;
        setClassName(data.class.name);
        setStudents(data.students);
        setMarks(Object.fromEntries(data.students.map((s) => [s.studentId, s.status ?? ""])));
        setError("");
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    load();
    return () => {
      cancelled = true;
    };
  }, [id, date]);
 
  function markAll(status) {
    setMarks(Object.fromEntries(students.map((s) => [s.studentId, status])));
  }
 
  async function handleSave() {
    setError("");
    setMessage("");
    const list = students
      .filter((s) => marks[s.studentId] !== "")
      .map((s) => ({ studentId: s.studentId, status: marks[s.studentId] }));
    if (list.length === 0) {
      setError("Mark at least one pupil first.");
      return;
    }
    try {
      await request("/api/classes/" + id + "/attendance", sendJson("PUT", { date, marks: list }));
      setMessage("Saved.");
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="container">
      <h2>{className}</h2>
      <ClassTabs classId={id} />
 
      <div className="field term-select">
        <label htmlFor="date">Date</label>
        <input id="date" type="date" value={date} max={today()} onChange={(event) => setDate(event.target.value)} />
      </div>
 
      {students === null && !error && <p>Loading...</p>}
      {students && (
        <>
          <p>
            <button className="button small solid" onClick={() => markAll("present")}>
              Mark everyone present
            </button>
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pupil</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 && (
                  <tr>
                    <td colSpan="2">Nobody is in this class.</td>
                  </tr>
                )}
                {students.map((student) => (
                  <tr key={student.studentId}>
                    <td>{student.name}</td>
                    <td>
                      <select
                        aria-label={"Status for " + student.name}
                        value={marks[student.studentId] ?? ""}
                        onChange={(event) =>
                          setMarks((current) => ({ ...current, [student.studentId]: event.target.value }))
                        }
                      >
                        <option value="">Not marked</option>
                        {STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="button solid" onClick={handleSave}>
            Save register
          </button>
          {message && <span className="saved"> {message}</span>}
        </>
      )}
      <p className="error">{error}</p>
    </main>
  );
}