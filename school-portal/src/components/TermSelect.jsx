import { useSchool } from "../context/SchoolContext.jsx";
 
// A drop-down of the school's terms. An empty value means "the current term".
export default function TermSelect({ value, onChange }) {
  const { terms } = useSchool();
  return (
    <div className="field term-select">
      <label htmlFor="term">Term</label>
      <select id="term" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Current term</option>
        {terms.map((term) => (
          <option key={term.id} value={term.id}>
            {term.name}
            {term.isCurrent ? " (current)" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}