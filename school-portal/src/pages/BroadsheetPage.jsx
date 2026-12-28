import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useSchoolData } from "../context/SchoolDataContext.jsx";
import { classStats } from "../lib/grading.js";
import StatsRow from "../components/StatsRow.jsx";
import SearchBox from "../components/SearchBox.jsx";
import BroadsheetTable from "../components/BroadsheetTable.jsx";
import AddStudentForm from "../components/AddStudentForm.jsx";
 
export default function BroadsheetPage() {
  const { user } = useAuth();
  const { school, results, loading, error, addStudent, deleteStudent } = useSchoolData();
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState("");
 
  if (loading) return <p className="container">Loading...</p>;
  if (error) return <p className="container error">{error}</p>;
 
  async function handleDelete(id) {
    try {
      setActionError("");
      await deleteStudent(id);
    } catch (err) {
      setActionError(err.message);
    }
  }
 
  // The server already ranked everyone. We only filter what is shown.
  const term = search.trim().toLowerCase();
  const visible = results.filter((student) => student.name.toLowerCase().includes(term));
 
  return (
    <main className="container">
      <h2>Class Broadsheet</h2>
      <p className="note">
        {school.name} - {school.term}
      </p>
 
      <StatsRow stats={classStats(results)} />
      <SearchBox value={search} onChange={setSearch} />
      <BroadsheetTable
        students={visible}
        onDelete={handleDelete}
        canDelete={user.role === "admin"}
      />
      <p className="error">{actionError}</p>
 
      <h2 className="section-gap">Add a student</h2>
      <AddStudentForm onAdd={addStudent} />
    </main>
  );
}