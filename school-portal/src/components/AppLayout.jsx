import { Outlet } from "react-router-dom";
import Navbar from "./Navbar.jsx";

// The frame around every signed-in page: navbar on top, page in the middle
export default function AppLayout() {
  return (
<>
<Navbar />
<Outlet />
<footer>
<p>&copy; 2026 My School. All rights reserved.</p>
</footer>
</>
  );
}
