// A "controlled" input: the parent owns the value
export default function SearchBox({ value, onChange }) {
  return (
<div className="toolbar">
<input
        type="search"
        placeholder="Search by name..."
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
</div>
  );
}
