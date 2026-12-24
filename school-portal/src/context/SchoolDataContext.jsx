import { createContext, useContext, useEffect, useState } from "react";

const SchoolDataContext = createContext(null);

// One helper for every call to our API
async function request(url, options) {
  const response = await fetch(url, options);
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Request failed (status " + response.status + ")");
  }
  return data;
}

function sendJson(method, body) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

async function loadAll() {
  const [schoolData, studentData] = await Promise.all([
    request("/api/school"),
    request("/api/students")
  ]);
  return { school: schoolData.school, students: studentData.students };
}

export function SchoolDataProvider({ children }) {
  const [school, setSchool] = useState({ name: "My School", term: "" });
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load everything once, when the app starts
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await loadAll();
        if (!cancelled) {
          setSchool(data.school);
          setResults(data.students);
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

  async function reload() {
    const data = await loadAll();
    setSchool(data.school);
    setResults(data.students);
  }

  async function addStudent(name, scores) {
    await request("/api/students", sendJson("POST", { name, scores }));
    await reload();
  }

  async function deleteStudent(id) {
    await request("/api/students/" + id, { method: "DELETE" });
    await reload();
  }

  const value = { school, results, loading, error, addStudent, deleteStudent };

  return (
<SchoolDataContext.Provider value={value}>
      {children}
</SchoolDataContext.Provider>
  );
}

export function useSchoolData() {
  const context = useContext(SchoolDataContext);
  if (context === null) {
    throw new Error("useSchoolData must be used inside <SchoolDataProvider>");
  }
  return context;
}
