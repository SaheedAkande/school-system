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
    return <p className="note">No data yet.</p>;
  }

  const items = [
    ["Students", stats.count],
    ["Highest total", stats.highest],
    ["Lowest total", stats.lowest],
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
