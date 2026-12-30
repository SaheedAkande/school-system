
import { Navigate, Route, Routes } from "react-router-dom";

import ProtectedRoute from "./components/ProtectedRoute.jsx";
import AppLayout from "./components/AppLayout.jsx";

import LoginPage from "./pages/LoginPage.jsx";
import ChangePasswordPage from "./pages/ChangePasswordPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import ClassPage from "./pages/ClassPage.jsx";
import ScoreSheetPage from "./pages/ScoreSheetPage.jsx";
import AttendancePage from "./pages/AttendancePage.jsx";
import ReportCardPage from "./pages/ReportCardPage.jsx";
import AnnouncementsPage from "./pages/AnnouncementsPage.jsx";
import StudentsPage from "./pages/StudentsPage.jsx";
import SetupPage from "./pages/SetupPage.jsx";
import ClassSetupPage from "./pages/ClassSetupPage.jsx";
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
          <Route path="/students/:id/report" element={<ReportCardPage />} />
          <Route path="/announcements" element={<AnnouncementsPage />} />

          {/* Staff only */}
          <Route element={<ProtectedRoute allowedRoles={["admin", "teacher"]} />}>
            <Route path="/classes/:id" element={<ClassPage />} />
            <Route path="/classes/:id/scores" element={<ScoreSheetPage />} />
            <Route path="/classes/:id/attendance" element={<AttendancePage />} />
          </Route>

          {/* Administrators only */}
          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/setup/classes/:id" element={<ClassSetupPage />} />
            <Route path="/users" element={<UsersPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
