import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ClassTabs from "../components/ClassTabs.jsx";
import StatsRow from "../components/StatsRow.jsx";
import TermSelect from "../components/TermSelect.jsx";
import { request } from "../lib/api.js";
import { classStats } from "../lib/grading.js";
 
export default function ClassPage() {
  const { id } = useParams();
  const [termId, setTermId] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
 
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError("");
 
    async function load() {
      try {
        const query = termId ? "?termId=" + termId : "";
        const result = await request("/api/classes/" + id + "/broadsheet" + query);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    load();
    return () => {
      cancelled = true;
    };
  }, [id, termId]);
 
  if (error) return <p className="container error">{error}</p>;
  if (data === null) return <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>{data.class.name}</h2>
      <ClassTabs classId={id} />
      <TermSelect value={termId} onChange={setTermId} />
 
      <StatsRow stats={classStats(data.students)} />
 
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pos</th>
              <th>Name</th>
              {data.subjects.map((subject) => (
                <th key={subject.id}>{subject.name}</th>
              ))}
              <th>Total</th>
              <th>Average</th>
              <th>Grade</th>
            </tr>
          </thead>
          <tbody>
            {data.students.length === 0 && (
              <tr>
                <td colSpan={data.subjects.length + 5}>Nobody is in this class for this term.</td>
              </tr>
            )}
            {data.students.map((student) => (
              <tr key={student.id}>
                <td>{student.position ?? "-"}</td>
                <td>
                  <Link to={"/students/" + student.id + "/report"}>{student.name}</Link>
                </td>
                {student.scores.map((score, i) => (
                  <td key={data.subjects[i].id} className={score !== null && score < 40 ? "fail" : ""}>
                    {score ?? "-"}
                  </td>
                ))}
                <td>{student.total}</td>
                <td>{student.count > 0 ? student.average.toFixed(1) : "-"}</td>
                <td>{student.count > 0 ? student.grade : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}