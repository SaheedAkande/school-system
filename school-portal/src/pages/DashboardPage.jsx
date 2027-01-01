
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useSchool } from "../context/SchoolContext.jsx";
import { request } from "../lib/api.js";

export default function DashboardPage() {
  const { user } = useAuth();
  const { school } = useSchool();
  const [items, setItems] = useState(null);
  const [news, setNews] = useState([]);
  const [error, setError] = useState("");

  const isStaff = user.role === "admin" || user.role === "teacher";

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [main, announcements] = await Promise.all([
          request(isStaff ? "/api/classes" : "/api/me/students"),
          request("/api/announcements")
        ]);

        if (!cancelled) {
          setItems(isStaff ? main.classes : main.students);
          setNews(announcements.announcements.slice(0, 3));
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [isStaff]);

  if (error) return <p className="container error">{error}</p>;
  if (items === null) return <p className="container">Loading...</p>;

  return (
    <main className="container">
      <h2>Welcome, {user.name}</h2>

      <p className="note">
        {school.name} - {school.term}
      </p>

      {isStaff ? (
        <>
          <h3>{user.role === "admin" ? "All classes" : "Your classes"}</h3>

          {items.length === 0 && (
            <p className="note">
              {user.role === "admin"
                ? "No classes yet. Create some under Setup."
                : "You have not been assigned to a class yet. Please ask the administrator."}
            </p>
          )}

          <div className="card-grid">
            {items.map((cls) => (
              <Link key={cls.id} className="card" to={"/classes/" + cls.id}>
                <h3>{cls.name}</h3>
                <p>Open the class</p>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <>
          <h3>{items.length > 1 ? "Your children" : "Your report card"}</h3>

          {items.length === 0 && (
            <p className="note">
              No student is linked to your account yet. Please ask the school office.
            </p>
          )}

          <div className="card-grid">
            {items.map((student) => (
              <div key={student.id} className="card">
                <h3>{student.name}</h3>

                <p>{student.className ?? "Not in a class yet"}</p>

                <div className="dashboard-actions">
                  <Link
                    className="button small"
                    to={"/students/" + student.id + "/report"}
                  >
                    Report card
                  </Link>

                  {user.role === "parent" && (
                    <Link
                      className="button small"
                      to={"/accounts/" + student.id}
                    >
                      Fees
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 className="section-gap">Latest news</h3>

      {news.length === 0 && <p className="note">Nothing new.</p>}

      {news.map((item) => (
        <div className="card" key={item.id}>
          <strong>{item.title}</strong>
          <p className="note">
            {new Date(item.createdAt).toLocaleDateString()}
          </p>
          <p className="pre">{item.body}</p>
        </div>
      ))}

      <Link to="/announcements">All news</Link>
    </main>
  );
}
