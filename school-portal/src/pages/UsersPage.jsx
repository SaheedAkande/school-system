import { useEffect, useState } from "react";
import { request, sendJson } from "../lib/api.js";
import { ROLES, roleLabel } from "../lib/roles.js";

 
const EMPTY_FORM = { name: "", email: "", role: "teacher", password: "", studentId: "" };
 
export default function UsersPage() {
  const [students, setStudents] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
 
  async function loadUsers() {
    const data = await request("/api/users");
    setUsers(data.users);
  }
 
  useEffect(() => {
    let cancelled = false;
 
    async function load() {
      try {
        const [data, studentData] = await Promise.all([
  request("/api/users"),
  request("/api/students")
]);

if (!cancelled) {
  setUsers(data.users);
  setStudents(studentData.students);
}
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
 
    load();
    return () => {
      cancelled = true;
    };
  }, []);
 
  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }
 
  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
 
    const body = {
      name: form.name,
      email: form.email,
      role: form.role,
      password: form.password
    };
    if (form.role === "parent" || form.role === "student") {
      body.studentId = form.studentId;
    }
 
    try {
      await request("/api/users", sendJson("POST", body));
      setForm(EMPTY_FORM);
      await loadUsers();
    } catch (err) {
      setFormError(err.message);
    }
  }
 
  async function toggleActive(target) {
    try {
      setError("");
      await request(
        "/api/users/" + target.id + "/active",
        sendJson("POST", { active: !target.isActive })
      );
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  }
 
  const needsStudent = form.role === "parent" || form.role === "student";
 
  if (loading) return <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>Users</h2>
      <p className="error">{error}</p>
 
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last sign-in</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{roleLabel(u.role)}</td>
                <td>
                  <span className={u.isActive ? "badge" : "badge off"}>
                    {u.isActive ? "Active" : "Deactivated"}
                  </span>
                </td>
                <td>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never"}</td>
                <td>
                  <button className="link-button" onClick={() => toggleActive(u)}>
                    {u.isActive ? "Deactivate" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
 
      <h2 className="section-gap">Add a user</h2>
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="user-name">Name</label>
            <input
              id="user-name"
              value={form.name}
              onChange={(event) => updateField("name", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="user-email">Email</label>
            <input
              id="user-email"
              type="email"
              value={form.email}
              onChange={(event) => updateField("email", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="user-role">Role</label>
            <select
              id="user-role"
              value={form.role}
              onChange={(event) => updateField("role", event.target.value)}
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="user-password">Temporary password</label>
            <input
              id="user-password"
              type="text"
              autoComplete="off"
              value={form.password}
              onChange={(event) => updateField("password", event.target.value)}
            />
          </div>
          {needsStudent && (
            <div className="field">
              <label htmlFor="user-student">
                {form.role === "parent" ? "Child" : "Student record"}
              </label>
              <select
                id="user-student"
                value={form.studentId}
                onChange={(event) => updateField("studentId", event.target.value)}
              >
                <option value="">Choose a student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
 
        <button type="submit" className="button solid">
          Add user
        </button>
        <p className="error">{formError}</p>
        <p className="note">
          The person must replace the temporary password the first time they sign in.
        </p>
      </form>
    </main>
  );
}