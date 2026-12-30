import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import ClassTabs from "../components/ClassTabs.jsx";
import { request, sendJson } from "../lib/api.js";
import { isValidScore } from "../lib/grading.js";
 
export default function ScoreSheetPage() {
  const { id } = useParams();
  const [info, setInfo] = useState(null);   // the class, its subjects, and which I may enter
  const [subjectId, setSubjectId] = useState("");
  const [students, setStudents] = useState([]);
  const [values, setValues] = useState({});  // studentId -> what is typed in the box
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
 
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await request("/api/classes/" + id);
        if (!cancelled) setInfo(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);
 
  // Whenever a subject is chosen, load the sheet for it
  useEffect(() => {
    if (!subjectId) return;
    let cancelled = false;
 
    async function load() {
      try {
        const data = await request("/api/classes/" + id + "/sheet?subjectId=" + subjectId);
        if (cancelled) return;
        setStudents(data.students);
        setValues(Object.fromEntries(data.students.map((s) => [s.studentId, s.value === null ? "" : String(s.value)])));
        setMessage("");
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    load();
    return () => {
      cancelled = true;
    };
  }, [id, subjectId]);
 
  async function handleSave() {
    setError("");
    setMessage("");
 
    const scores = [];
    for (const student of students) {
      const text = values[student.studentId].trim();
      const value = text === "" ? null : Number(text);
      if (value !== null && !isValidScore(value)) {
        setError(student.name + ": a score is a whole number from 0 to 100.");
        return;
      }
      scores.push({ studentId: student.studentId, value });
    }
 
    try {
      await request("/api/classes/" + id + "/sheet", sendJson("PUT", { subjectId, scores }));
      setMessage("Saved.");
    } catch (err) {
      setError(err.message);
    }
  }
 
  if (info === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  const allowed = info.subjects.filter((s) => info.enterableSubjectIds.includes(s.id));
 
  return (
    <main className="container">
      <h2>{info.class.name}</h2>
      <ClassTabs classId={id} />
 
      {allowed.length === 0 ? (
        <p className="note">
          You cannot enter scores for this class in {info.term.name}. (Teachers can only enter the current
          term, for the subjects they are assigned to.)
        </p>
      ) : (
        <>
          <div className="field term-select">
            <label htmlFor="subject">Subject ({info.term.name})</label>
            <select id="subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
              <option value="">Choose a subject</option>
              {allowed.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
 
          {subjectId && (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pupil</th>
                      <th>Score (0 to 100)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student) => (
                      <tr key={student.studentId}>
                        <td>{student.name}</td>
                        <td>
                          <input
                            className="score-box"
                            inputMode="numeric"
                            aria-label={"Score for " + student.name}
                            value={values[student.studentId] ?? ""}
                            onChange={(event) =>
                              setValues((current) => ({ ...current, [student.studentId]: event.target.value }))
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="button solid" onClick={handleSave}>
                Save scores
              </button>
              {message && <span className="saved"> {message}</span>}
            </>
          )}
        </>
      )}
      <p className="error">{error}</p>
    </main>
  );
}