import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { request, sendJson } from "../lib/api.js";
import { formatMoney, parseMoney, toInputText } from "../lib/money.js";
 
// One pupil's fee account. The office can record payments; a parent can pay online.
export default function AccountPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const [account, setAccount] = useState(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [adjust, setAdjust] = useState({ amount: "", description: "" });
  const [key, setKey] = useState(() => crypto.randomUUID()); // makes a double click harmless
  const [error, setError] = useState("");
 
  const isAdmin = user.role === "admin";
 
  async function load() {
    setAccount(await request("/api/accounts/" + studentId));
  }
 
  useEffect(() => {
    let cancelled = false;
    async function first() {
      try {
        const data = await request("/api/accounts/" + studentId);
        if (!cancelled) setAccount(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    first();
    return () => {
      cancelled = true;
    };
  }, [studentId]);
 
  if (account === null) {
    return error ? (
      <main className="container">
        <p>{error}</p>
        <Link to="/dashboard">Back to the dashboard</Link>
      </main>
    ) : (
      <p className="container">Loading...</p>
    );
  }
 
  const money = (minor) => formatMoney(minor, account.currency);
 
  // Turns what was typed into whole smallest units, or shows a message
  function typedAmount(text) {
    const minor = parseMoney(text, account.currency);
    if (minor === null) setError("Enter an amount such as 150.50 (digits and one decimal point, greater than zero).");
    return minor;
  }
 
  async function handleRecord(event) {
    event.preventDefault();
    setError("");
    const amountMinor = typedAmount(amount);
    if (amountMinor === null) return;
    try {
      await request(
        "/api/accounts/" + studentId + "/payments",
        sendJson("POST", { amountMinor, method }, { "Idempotency-Key": key })
      );
      setAmount("");
      setKey(crypto.randomUUID()); // the next payment is a new one
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handlePayOnline(event) {
    event.preventDefault();
    setError("");
    const amountMinor = typedAmount(amount);
    if (amountMinor === null) return;
    try {
      const result = await request(
        "/api/accounts/" + studentId + "/pay",
        sendJson("POST", { amountMinor }, { "Idempotency-Key": key })
      );
      window.location.assign(result.checkoutUrl + "?payment=" + result.payment.id);
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handleAdjust(event) {
    event.preventDefault();
    setError("");
    // A minus sign is allowed here: a discount lowers the balance
    const negative = adjust.amount.trim().startsWith("-");
    const minor = parseMoney(adjust.amount.trim().replace(/^-/, ""), account.currency);
    if (minor === null) {
      setError("Enter an amount such as 25.00, or -25.00 for a discount.");
      return;
    }
    try {
      await request(
        "/api/accounts/" + studentId + "/adjustments",
        sendJson("POST", { amountMinor: negative ? -minor : minor, description: adjust.description })
      );
      setAdjust({ amount: "", description: "" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
 
  async function handleReverse(entry) {
    const reason = window.prompt("Why is this being reversed?");
    if (!reason) return;
    try {
      setError("");
      await request("/api/fees/entries/" + entry.id + "/reverse", sendJson("POST", { reason }));
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="container">
      <h2>Fees: {account.student.name}</h2>
      <div className="stats">
        <div className="stat">
          <strong data-testid="balance">{money(account.balanceMinor)}</strong>
          <span>{account.balanceMinor > 0 ? "Balance owed" : account.balanceMinor < 0 ? "Credit" : "Nothing owed"}</span>
        </div>
      </div>
      <p className="error">{error}</p>
 
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th className="money">Amount</th>
              <th className="money">Balance</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {account.entries.map((entry) => (
              <tr key={entry.id} className={entry.reversed ? "struck" : ""}>
                <td>{new Date(entry.createdAt).toLocaleDateString()}</td>
                <td>
                  {entry.description}
                  {entry.reversed ? " (reversed)" : ""}{" "}
                  {entry.paymentId && (
                    <Link to={"/payments/" + entry.paymentId + "/receipt"}>Receipt</Link>
                  )}
                </td>
                <td className="money">{money(entry.amountMinor)}</td>
                <td className="money">{money(entry.balanceAfterMinor)}</td>
                <td>
                  {isAdmin && entry.kind !== "reversal" && !entry.reversed && (
                    <button className="link-button" onClick={() => handleReverse(entry)}>
                      Reverse
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
 
      {isAdmin ? (
        <>
          <form onSubmit={handleRecord} className="card section-gap">
            <h3>Record a payment</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="pay-amount">Amount ({account.currency})</label>
                <input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pay-method">Method</label>
                <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                </select>
              </div>
            </div>
            <button type="submit" className="button solid">
              Record payment
            </button>
          </form>
 
          <form onSubmit={handleAdjust} className="card">
            <h3>Discount or extra charge</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="adj-amount">Amount (use - for a discount)</label>
                <input id="adj-amount" inputMode="decimal" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="adj-desc">Reason</label>
                <input id="adj-desc" value={adjust.description} onChange={(e) => setAdjust({ ...adjust, description: e.target.value })} />
              </div>
            </div>
            <button type="submit" className="button solid">
              Add to the account
            </button>
          </form>
        </>
      ) : (
        account.balanceMinor > 0 && (
          <form onSubmit={handlePayOnline} className="card section-gap">
            <h3>Pay online</h3>
            <div className="field term-select">
              <label htmlFor="online-amount">Amount ({account.currency})</label>
              <input id="online-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <button type="submit" className="button solid">
              Pay now
            </button>{" "}
            <button
              type="button"
              className="button small"
              onClick={() => setAmount(toInputText(account.balanceMinor, account.currency))}
            >
              Pay the full balance
            </button>
          </form>
        )
      )}
    </main>
  );
}