
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import TermSelect from "../components/TermSelect.jsx";
import { request } from "../lib/api.js";

export default function ReportCardPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [termId, setTermId] = useState("");
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setReport(null);
    setError("");

    async function load() {
      try {
        const query = termId ? "?termId=" + termId : "";
        const data = await request("/api/students/" + id + "/report" + query);
        if (!cancelled) setReport(data.report);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id, termId]);

  if (error) {
    return (
      <main className="container">
        <p>{error === "Student not found" ? "Student not found." : error}</p>
        <Link to="/dashboard">Back to the dashboard</Link>
      </main>
    );
  }
  if (report === null) return <p className="container">Loading...</p>;

  const a = report.attendance;

  return (
    <main className="container report">
      <div className="no-print">
        <button className="button solid small" onClick={() => navigate(-1)}>
          Back
        </button>{" "}
        <button className="button solid small" onClick={() => window.print()}>
          Print
        </button>{" "}
        <a
          className="button small"
          href={"/api/students/" + id + "/report.pdf" + (termId ? "?termId=" + termId : "")}
          target="_blank"
          rel="noreferrer"
        >
          Download PDF
        </a>
        <TermSelect value={termId} onChange={setTermId} />
      </div>

      <h2 className="section-gap">{report.school}</h2>
      <h3>Report card: {report.student.name}</h3>
      <p className="note">
        {report.term.name} - {report.class ? report.class.name : "Not in a class this term"}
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
            {report.subjects.map((subject, i) => (
              <tr key={subject.id}>
                <td>{subject.name}</td>
                <td className={report.scores[i] !== null && report.scores[i] < 40 ? "fail" : ""}>
                  {report.scores[i] ?? "not entered"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="result">
        <p>
          Total: <strong>{report.total}</strong>
        </p>
        <p>
          Average: <strong>{report.average.toFixed(1)}</strong>
        </p>
        <p>
          Grade: <strong>{report.grade}</strong> {report.remark && "(" + report.remark + ")"}
        </p>
        <p>
          Position in class:{" "}
          <strong>{report.position ?? "-"}</strong>
          {report.classSize ? " of " + report.classSize : ""}
        </p>
        {!report.complete && <p className="note">Some scores have not been entered yet.</p>}
      </div>

      <div className="result">
        <p>
          <strong>Attendance</strong>
        </p>
        <p>
          Present: {a.present} - Late: {a.late} - Excused: {a.excused} - Absent: {a.absent} (of {a.total} days
          marked)
        </p>
      </div>
    </main>
  );
}
