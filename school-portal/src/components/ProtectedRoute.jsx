import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
 
// Wrap routes with this to require sign-in, and optionally certain roles.
// REMEMBER: this only decides what the SCREEN shows. The server enforces the rules.
export default function ProtectedRoute({ allowedRoles, allowPasswordChange = false }) {
  const { user, loading } = useAuth();
 
  // We are still asking the server whether a session exists
  if (loading) {
    return <p className="container">Loading...</p>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  // A temporary password must be replaced before anything else
  if (user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}