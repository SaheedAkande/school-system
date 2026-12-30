function StatCard({ label, value }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
 
export default function StatsRow({ stats }) {
  if (!stats) {
    return <p className="note">No scores entered yet.</p>;
  }
 
  const items = [
    ["Pupils", stats.count],
    ["Highest average", stats.highest.toFixed(1)],
    ["Lowest average", stats.lowest.toFixed(1)],
    ["Class average", stats.classAverage.toFixed(1)]
  ];
 
  return (
    <div className="stats">
      {items.map(([label, value]) => (
        <StatCard key={label} label={label} value={value} />
      ))}
    </div>
  );
}