import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useSchoolData } from "../context/SchoolDataContext.jsx";
import { classStats } from "../lib/grading.js";
import StatsRow from "../components/StatsRow.jsx";

export default function DashboardPage() {
  const { user } = useAuth();
  const { school, results, loading, error } = useSchoolData();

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
</>
      ) : (
<Link className="button solid" to="/my-results">
          View results
</Link>
      )}
</main>
  );
}
