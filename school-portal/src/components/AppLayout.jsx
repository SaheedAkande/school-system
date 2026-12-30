import { Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import Navbar from "./Navbar.jsx";

// The frame around every signed-in page: navbar on top, page in the middle
export default function AppLayout() {
  const { user } = useAuth();

  return (
    <>
      <Navbar />
      <Outlet />
      <footer>
        <p>&copy; 2026 {user.school.name}. All rights reserved.</p>
      </footer>
    </>
  );
}