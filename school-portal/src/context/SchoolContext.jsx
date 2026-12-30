import { createContext, useContext, useEffect, useState } from "react";
import { request } from "../lib/api.js";
import { useAuth } from "./AuthContext.jsx";
 
const SchoolContext = createContext(null);
 
// The things everyone in a school shares: its name, its terms and its subjects.
// (Students, classes and so on are loaded by the pages that need them.)
export function SchoolProvider({ children }) {
  const { user } = useAuth();
  const [school, setSchool] = useState({ name: "", term: "" });
  const [terms, setTerms] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loadedFor, setLoadedFor] = useState(null);
  const [error, setError] = useState("");
 
  const userId = user ? user.id : null;
  const ready = Boolean(user) && !user.mustChangePassword;
  const loading = ready && loadedFor !== userId;
 
  async function fetchAll() {
    const [schoolData, termData, subjectData] = await Promise.all([
      request("/api/school"),
      request("/api/terms"),
      request("/api/subjects")
    ]);
    return { school: schoolData.school, terms: termData.terms, subjects: subjectData.subjects };
  }
 
  useEffect(() => {
    // Signed out? Throw away anything we were holding.
    if (!ready) {
      setTerms([]);
      setSubjects([]);
      setError("");
      setLoadedFor(null);
      return;
    }
 
    let cancelled = false;
 
    async function load() {
      try {
        const data = await fetchAll();
        if (!cancelled) {
          setSchool(data.school);
          setTerms(data.terms);
          setSubjects(data.subjects);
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
  }, [ready, userId]);
 
  // Call this after changing subjects or terms
  async function reload() {
    const data = await fetchAll();
    setSchool(data.school);
    setTerms(data.terms);
    setSubjects(data.subjects);
  }
 
  const currentTerm = terms.find((t) => t.isCurrent) ?? null;
  const value = { school, terms, subjects, currentTerm, loading, error, reload };
 
  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>;
}
 
export function useSchool() {
  const context = useContext(SchoolContext);
  if (context === null) {
    throw new Error("useSchool must be used inside <SchoolProvider>");
  }
  return context;
}