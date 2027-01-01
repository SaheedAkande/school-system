
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request, sendJson } from "../lib/api.js";
import { formatMoney, parseMoney } from "../lib/money.js";

// The school office: what we charge, billing, and who owes what
export default function FeesPage() {
  const [data, setData] = useState(null);       // { currency, items, term }
  const [balances, setBalances] = useState(null);
  const [classes, setClasses] = useState([]);
  const [form, setForm] = useState({ name: "", amount: "", classId: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function fetchAll() {
    const [items, owed, cls] = await Promise.all([
      request("/api/fees/items"),
      request("/api/fees/balances"),
      request("/api/classes")
    ]);
    return { items, owed, cls };
  }

  function apply({ items, owed, cls }) {
    setData(items);
    setBalances(owed);
    setClasses(cls.classes);
  }

  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const result = await fetchAll();
        if (!cancelled) apply(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action) {
    try {
      setError("");
      await action();
      apply(await fetchAll());
    } catch (err) {
      setError(err.message);
    }
  }

  function handleAdd(event) {
    event.preventDefault();
    // "1500.50" becomes the whole number 150050. No decimals are ever used.
    const amountMinor = parseMoney(form.amount, data.currency);
    if (amountMinor === null) {
      setError("Enter an amount such as 1500.50 (digits and one decimal point).");
      return;
    }
    run(async () => {
      await request("/api/fees/items", sendJson("POST", { name: form.name, amountMinor, classId: form.classId }));
      setForm({ name: "", amount: "", classId: "" });
      setMessage("");
    });
  }

  function handleBill() {
    run(async () => {
      const result = await request("/api/fees/bill", sendJson("POST", {}));
      setMessage(
        "Billing finished: " + result.created + " new charges made, " + result.skipped + " already billed."
      );
    });
  }

  function handleRemind() {
    run(async () => {
      const result = await request("/api/fees/reminders", sendJson("POST", {}));
      setMessage(
        "Reminders: " + result.queued + " messages are on their way, for " + result.students + " pupils who owe money" +
          (result.duplicates ? " (" + result.duplicates + " were already sent today)" : "") +
          (result.notSubscribed ? " (" + result.notSubscribed + " parents have turned them off)." : ".")
      );
    });
  }

  if (data === null) return error ? <p className="container error">{error}</p> : <p className="container">Loading...</p>;

  const money = (minor) => formatMoney(minor, data.currency);

  return (
    <main className="container">
      <h2>Fees</h2>
      <p className="note">
        {data.term.name} - amounts in {data.currency}
      </p>
      <p className="error">{error}</p>

      <h3>What we charge</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Fee</th>
              <th>For</th>
              <th className="money">Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 && (
              <tr>
                <td colSpan="4">No fees yet for this term.</td>
              </tr>
            )}
            {data.items.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{item.className ?? "Every class"}</td>
                <td className="money">{money(item.amountMinor)}</td>
                <td>
                  <button
                    className="link-button"
                    onClick={() => run(() => request("/api/fees/items/" + item.id, { method: "DELETE" }))}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={handleAdd} className="card section-gap">
        <h3>Add a fee</h3>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="fee-name">Name</label>
            <input id="fee-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="fee-amount">Amount ({data.currency})</label>
            <input id="fee-amount" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="fee-class">For</label>
            <select id="fee-class" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">Every class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="submit" className="button solid">
          Add fee
        </button>
      </form>

      <p>
        <button className="button solid" onClick={handleBill}>
          Bill this term
        </button>{" "}
        <button className="button" onClick={handleRemind}>
          Send fee reminders
        </button>{" "}
        <span className="note">Billing charges each pupil once. Reminders go to the parents of pupils who owe money, at most once a day each.</span>
      </p>
      {message && <p className="saved">{message}</p>}

      <h3 className="section-gap">Who owes what</h3>
      <p>
        Total owed: <strong>{money(balances.totalOwedMinor)}</strong>
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pupil</th>
              <th>Class</th>
              <th className="money">Balance</th>
            </tr>
          </thead>
          <tbody>
            {balances.students.map((s) => (
              <tr key={s.studentId}>
                <td>
                  <Link to={"/accounts/" + s.studentId}>{s.name}</Link>
                </td>
                <td>{s.className ?? "-"}</td>
                <td className={"money" + (s.balanceMinor > 0 ? " fail" : "")}>{money(s.balanceMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
