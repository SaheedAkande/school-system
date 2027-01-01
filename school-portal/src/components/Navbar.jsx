
import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { roleLabel } from "../lib/roles.js";

const ALL = ["admin", "teacher", "parent", "student"];

const LINKS = [
  { to: "/dashboard", label: "Dashboard", roles: ALL },
  { to: "/students", label: "Students", roles: ["admin"] },
  { to: "/setup", label: "Setup", roles: ["admin"] },
  { to: "/users", label: "Users", roles: ["admin"] },
  { to: "/fees", label: "Fees", roles: ["admin"] },
  { to: "/announcements", label: "News", roles: ALL },
  { to: "/change-password", label: "Password", roles: ALL },
  { to: "/live", label: "Live classes", roles: ALL },
  { to: "/notifications", label: "Messages", roles: ["admin"] },
  { to: "/settings", label: "Settings", roles: ALL }
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const visibleLinks = LINKS.filter((link) => link.roles.includes(user.role));

  return (
    <header className="site-header">
      <div className="logo">{user.school.name}</div>
      <nav>
        {visibleLinks.map((link) => (
          <NavLink key={link.to} to={link.to}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="user-box">
        <span>
          {user.name} ({roleLabel(user.role)})
        </span>
        <button className="button small" onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
