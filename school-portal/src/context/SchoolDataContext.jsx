import { createContext, useContext, useEffect, useState } from "react";
import { request, sendJson } from "../lib/api.js";
import { useAuth } from "./AuthContext.jsx";
 
const SchoolDataContext = createContext(null);
 
// Staff get the whole class. Parents and students get only their own records.
// The SERVER decides what each person may see. We just ask the right door.
async function loadAll(isStaff) {
  const [schoolData, studentData] = await Promise.all([
    request("/api/school"),
    request(isStaff ? "/api/students" : "/api/me/students")
  ]);
  return {
    school: schoolData.school,
    students: studentData.students,
    classSize: studentData.classSize
  };
}
 
export function SchoolDataProvider({ children }) {
  const { user } = useAuth();
  const [school, setSchool] = useState({ name: "My School", term: "" });
  const [results, setResults] = useState([]);
  const [classSize, setClassSize] = useState(0);
  const [loadedFor, setLoadedFor] = useState(null); // which user the data belongs to
  const [error, setError] = useState("");
 
  const userId = user ? user.id : null;
  const isStaff = user ? user.role === "admin" || user.role === "teacher" : false;
  const ready = Boolean(user) && !user.mustChangePassword;
  const loading = ready && loadedFor !== userId;
 
  useEffect(() => {
    // Signed out (or not allowed yet)? Throw away anything we were holding,
    // so the next person to sign in on this browser never sees it.
    if (!ready) {
      setResults([]);
      setClassSize(0);
      setError("");
      setLoadedFor(null);
      return;
    }
 
    let cancelled = false;
 
    async function load() {
      try {
        const data = await loadAll(isStaff);
        if (!cancelled) {
          setSchool(data.school);
          setResults(data.students);
          setClassSize(data.classSize);
          setError("");
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoadedFor(userId);
      }
    }
 
    load();
    return () => {
      cancelled = true;
    };
  }, [ready, userId, isStaff]);
 
  async function reload() {
    const data = await loadAll(isStaff);
    setSchool(data.school);
    setResults(data.students);
    setClassSize(data.classSize);
  }
 
  async function addStudent(name, scores) {
    await request("/api/students", sendJson("POST", { name, scores }));
    await reload();
  }
 
  async function deleteStudent(id) {
    await request("/api/students/" + id, { method: "DELETE" });
    await reload();
  }
 
  const value = { school, results, classSize, loading, error, addStudent, deleteStudent };
 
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