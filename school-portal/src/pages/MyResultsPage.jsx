import { Navigate } from "react-router-dom";
import { useSchoolData } from "../context/SchoolDataContext.jsx";
 
// A shortcut for parents and students. One record? Open it. Several? Pick on the dashboard.
export default function MyResultsPage() {
  const { loading, results } = useSchoolData();
 
  if (loading) return <p className="container">Loading...</p>;
 
  if (results.length === 1) {
    return <Navigate to={"/students/" + results[0].id} replace />;
  }
  return <Navigate to="/dashboard" replace />;
}