import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { request } from "../lib/api.js";
 
// Where the parent lands after paying. The real answer comes from the provider's
// message to the server, which can be a moment behind, so we ask again until it arrives.
export default function PaymentResultPage() {
  const { id } = useParams();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState("");
 
  useEffect(() => {
    let cancelled = false;
    let timer = null;
 
    async function check(attempt) {
      try {
        const data = await request("/api/payments/" + id);
        if (cancelled) return;
        setPayment(data.payment);
        if (data.payment.status === "pending" && attempt < 20) {
          timer = setTimeout(() => check(attempt + 1), 1500);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
 
    check(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);
 
  if (error) return <p className="container error">{error}</p>;
  if (payment === null) return <p className="container">Checking your payment...</p>;
 
  return (
    <main className="container">
      <h2>Payment {payment.status}</h2>
      {payment.status === "pending" && <p>We are waiting for confirmation from the payment provider. This page will update.</p>}
      {payment.status === "succeeded" && (
        <p>
          Thank you. Your payment was received. <Link to={"/payments/" + id + "/receipt"}>View your receipt</Link>
        </p>
      )}
      {payment.status === "failed" && <p>The payment did not go through. You have not been charged. Please try again.</p>}
      <p>
        <Link to="/dashboard">Back to the dashboard</Link>
      </p>
    </main>
  );
}