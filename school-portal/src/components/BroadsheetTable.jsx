import { Link } from "react-router-dom";
import { SUBJECTS } from "../lib/grading.js";
 
export default function BroadsheetTable({ students, onDelete, canDelete }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pos</th>
            <th>Name</th>
            {SUBJECTS.map((subject) => (
              <th key={subject}>{subject}</th>
            ))}
            <th>Total</th>
            <th>Average</th>
            <th>Grade</th>
            <th>Remark</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {students.length === 0 && (
            <tr>
              <td colSpan={SUBJECTS.length + 7}>No students match.</td>
            </tr>
          )}
          {students.map((student) => (
            <tr key={student.id}>
              <td>{student.position}</td>
              <td>
                <Link to={"/students/" + student.id}>{student.name}</Link>
              </td>
              {student.scores.map((score, i) => (
                <td key={SUBJECTS[i]} className={score < 40 ? "fail" : ""}>
                  {score}
                </td>
              ))}
              <td>{student.total}</td>
              <td>{student.average.toFixed(1)}</td>
              <td>{student.grade}</td>
              <td>{student.remark}</td>
              <td>
                {canDelete && (
                  <button className="link-button" onClick={() => onDelete(student.id)}>
                    Delete
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}