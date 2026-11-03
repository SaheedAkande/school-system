import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocalStorage } from "../hooks/useLocalStorage.js";
import { buildResults } from "../lib/grading.js";

const SchoolDataContext = createContext(null);

export function SchoolDataProvider({ children }) {
  const [seedStudents, setSeedStudents] = useState([]);
  const [school, setSchool] = useState({ name: "My School", term: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [addedStudents, setAddedStudents] = useLocalStorage("school-added-students", []);

  // Load the class list once, when the app starts
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch("/data/students.json");
        if (!response.ok) {
          throw new Error("Could not load students (status " + response.status + ")");
        }
        const data = await response.json();
        if (!cancelled) {
          setSeedStudents(data.students);
          setSchool({ name: data.school, term: data.term });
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

  // Rank everyone. Recalculated only when the data changes.
  const results = useMemo(
    () => buildResults([...seedStudents, ...addedStudents]),
    [seedStudents, addedStudents]
  );

  function addStudent(name, scores) {
    const student = { id: "u" + Date.now(), name: name.trim(), scores, added: true };
    setAddedStudents((current) => [...current, student]);
  }

  function deleteStudent(id) {
    setAddedStudents((current) => current.filter((student) => student.id !== id));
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
