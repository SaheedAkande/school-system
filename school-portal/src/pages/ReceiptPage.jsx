import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { request } from "../lib/api.js";
import { formatMoney } from "../lib/money.js";
 
export default function ReceiptPage() {
  const { id } = useParams();
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");
 
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await request("/api/payments/" + id + "/receipt");
        if (!cancelled) setReceipt(data.receipt);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);
 
  if (error) {
    return (
      <main className="container">
        <p>{error}</p>
        <Link to="/dashboard">Back to the dashboard</Link>
      </main>
    );
  }
  if (receipt === null) return <p className="container">Loading...</p>;
 
  return (
    <main className="container report">
      <div className="no-print">
        <button className="button solid small" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      <h2 className="section-gap">{receipt.school}</h2>
      <h3>Receipt no. {receipt.receiptNo}</h3>
      <div className="result">
        <p>
          Received with thanks for <strong>{receipt.student}</strong>
        </p>
        <p>
          Amount: <strong>{formatMoney(receipt.amountMinor, receipt.currency)}</strong>
        </p>
        <p>Method: {receipt.method.replace("_", " ")}</p>
        <p>Date: {new Date(receipt.date).toLocaleDateString()}</p>
        <p className="note">Reference: {receipt.reference}</p>
        {receipt.note && <p className="note">{receipt.note}</p>}
      </div>
    </main>
  );
}