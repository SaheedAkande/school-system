import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { roleLabel } from "../lib/roles.js";
 
const LINKS = [
  { to: "/dashboard", label: "Dashboard", roles: ["admin", "teacher", "parent", "student"] },
  { to: "/broadsheet", label: "Broadsheet", roles: ["admin", "teacher"] },
  { to: "/users", label: "Users", roles: ["admin"] },
  { to: "/my-results", label: "My results", roles: ["parent", "student"] },
  { to: "/change-password", label: "Password", roles: ["admin", "teacher", "parent", "student"] }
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