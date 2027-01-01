import { useEffect, useState } from "react";
import { request } from "../lib/api.js";
 
// The administrator's view of the outbox: what was sent, what is waiting, what failed
export default function NotificationsPage() {
  const [status, setStatus] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
 
  async function fetchList(filter) {
    return request("/api/notifications" + (filter ? "?status=" + filter : ""));
  }
 
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await fetchList(status);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [status]);
 
  async function handleRetry(id) {
    try {
      setError("");
      await request("/api/notifications/" + id + "/retry", { method: "POST" });
      setData(await fetchList(status));
    } catch (err) {
      setError(err.message);
    }
  }
 
  if (data === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;
 
  return (
    <main className="container">
      <h2>Messages</h2>
      <div className="stats">
        {Object.entries(data.counts).map(([name, count]) => (
          <div className="stat" key={name}>
            <strong>{count}</strong>
            <span>{name}</span>
          </div>
        ))}
      </div>
      <p className="error">{error}</p>
 
      <div className="field term-select">
        <label htmlFor="status">Show</label>
        <select id="status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Everything</option>
          <option value="queued">Waiting</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
        </select>
      </div>
 
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>To</th>
              <th>What</th>
              <th>Status</th>
              <th>Tries</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.notifications.length === 0 && (
              <tr>
                <td colSpan="5">Nothing here.</td>
              </tr>
            )}
            {data.notifications.map((m) => (
              <tr key={m.id}>
                <td>
                  {m.userName}
                  <br />
                  <span className="note">{m.channel}: {m.to}</span>
                </td>
                <td>{m.subject ?? m.kind}</td>
                <td className={m.status === "failed" ? "fail" : ""}>
                  {m.status}
                  {m.lastError ? <span className="note"> ({m.lastError})</span> : null}
                </td>
                <td>{m.attempts}</td>
                <td>
                  {m.status === "failed" && (
                    <button className="link-button" onClick={() => handleRetry(m.id)}>
                      Try again
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}