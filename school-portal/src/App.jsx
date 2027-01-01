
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
import FeesPage from "./pages/FeesPage.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import SandboxCheckoutPage from "./pages/SandboxCheckoutPage.jsx";
import PaymentResultPage from "./pages/PaymentResultPage.jsx";
import ReceiptPage from "./pages/ReceiptPage.jsx";

import SettingsPage from "./pages/SettingsPage.jsx";
import LiveClassesPage from "./pages/LiveClassesPage.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import UnsubscribePage from "./pages/UnsubscribePage.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Opened from an email, so nobody needs to be signed in */}
      <Route path="/unsubscribe" element={<UnsubscribePage />} />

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

          {/* Available to all signed-in users */}
          <Route path="/live" element={<LiveClassesPage />} />
          <Route path="/settings" element={<SettingsPage />} />

          {/* Administrators and parents: fees and payments */}
          <Route element={<ProtectedRoute allowedRoles={["admin", "parent"]} />}>
            <Route path="/accounts/:studentId" element={<AccountPage />} />
            <Route path="/pay/sandbox/:reference" element={<SandboxCheckoutPage />} />
            <Route path="/payments/:id/result" element={<PaymentResultPage />} />
            <Route path="/payments/:id/receipt" element={<ReceiptPage />} />
          </Route>

          {/* Staff only */}
          <Route element={<ProtectedRoute allowedRoles={["admin", "teacher"]} />}>
            <Route path="/classes/:id" element={<ClassPage />} />
            <Route path="/classes/:id/scores" element={<ScoreSheetPage />} />
            <Route path="/classes/:id/attendance" element={<AttendancePage />} />
          </Route>

          {/* Administrators only */}
          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/fees" element={<FeesPage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/setup/classes/:id" element={<ClassSetupPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
