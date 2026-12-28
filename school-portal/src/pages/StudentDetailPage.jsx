import { Link, useNavigate, useParams } from "react-router-dom";
import { useSchoolData } from "../context/SchoolDataContext.jsx";
import { SUBJECTS } from "../lib/grading.js";
 
export default function StudentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { school, results, classSize, loading } = useSchoolData();
 
  if (loading) return <p className="container">Loading...</p>;
 
  // The server only ever sent the records this person may see, so a record
  // that is not in the list is "not found" (whether it exists or not).
  const student = results.find((s) => s.id === id);
  if (!student) {
    return (
      <main className="container">
        <p>Student not found.</p>
        <Link to="/dashboard">Back to the dashboard</Link>
      </main>
    );
  }
 
  return (
    <main className="container">
      <button className="button solid small" onClick={() => navigate(-1)}>
        Back
      </button>
      <h2 className="section-gap">Report card: {student.name}</h2>
      <p className="note">
        {school.name} - {school.term}
      </p>
 
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Subject</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {SUBJECTS.map((subject, i) => (
              <tr key={subject}>
                <td>{subject}</td>
                <td className={student.scores[i] < 40 ? "fail" : ""}>{student.scores[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
 
      <div className="result">
        <p>
          Total: <strong>{student.total}</strong>
        </p>
        <p>
          Average: <strong>{student.average.toFixed(1)}</strong>
        </p>
        <p>
          Grade: <strong>{student.grade}</strong> ({student.remark})
        </p>
        <p>
          Position in class: <strong>{student.position}</strong> of {classSize}
        </p>
      </div>
    </main>
  );
}