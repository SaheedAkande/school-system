import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import AppLayout from "./components/AppLayout.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ChangePasswordPage from "./pages/ChangePasswordPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import BroadsheetPage from "./pages/BroadsheetPage.jsx";
import StudentDetailPage from "./pages/StudentDetailPage.jsx";
import MyResultsPage from "./pages/MyResultsPage.jsx";
import UsersPage from "./pages/UsersPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
 
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
 
      {/* Signed in, even if the password still has to be changed */}
      <Route element={<ProtectedRoute allowPasswordChange />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
      </Route>
 
      {/* Signed in, and the password is fine */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/students/:id" element={<StudentDetailPage />} />
          <Route path="/my-results" element={<MyResultsPage />} />
 
          {/* Staff only */}
          <Route element={<ProtectedRoute allowedRoles={["admin", "teacher"]} />}>
            <Route path="/broadsheet" element={<BroadsheetPage />} />
          </Route>
 
          {/* Administrators only */}
          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/users" element={<UsersPage />} />
          </Route>
        </Route>
      </Route>
 
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}