import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

// A shortcut for parents and students: jump to their own report card
export default function MyResultsPage() {
  const { user } = useAuth();

  if (!user.studentId) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to={"/students/" + user.studentId} replace />;
}
