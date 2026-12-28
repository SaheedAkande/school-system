import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useSchoolData } from "../context/SchoolDataContext.jsx";
import { classStats } from "../lib/grading.js";
import StatsRow from "../components/StatsRow.jsx";
 
export default function DashboardPage() {
  const { user } = useAuth();
  const { school, results, classSize, loading, error } = useSchoolData();
 
  if (loading) return <p className="container">Loading...</p>;
  if (error) return <p className="container error">{error}</p>;
 
  const isStaff = user.role === "admin" || user.role === "teacher";
 
  return (
    <main className="container">
      <h2>Welcome, {user.name}</h2>
      <p className="note">
        {school.name} - {school.term}
      </p>
 
      {isStaff ? (
        <>
          <StatsRow stats={classStats(results)} />
          <Link className="button solid" to="/broadsheet">
            Open the broadsheet
          </Link>
          {user.role === "admin" && (
            <>
              {" "}
              <Link className="button solid" to="/users">
                Manage users
              </Link>
            </>
          )}
        </>
      ) : (
        <>
          <h3 className="section-gap">{results.length > 1 ? "Your children" : "Your results"}</h3>
          {results.length === 0 && (
            <p className="note">No student is linked to your account yet. Please ask the school office.</p>
          )}
          <div className="card-grid">
            {results.map((student) => (
              <Link key={student.id} className="card" to={"/students/" + student.id}>
                <h3>{student.name}</h3>
                <p>
                  Position {student.position} of {classSize} - Grade {student.grade}
                </p>
              </Link>
            ))}
          </div>
        </>
      )}
    </main>
  );
}