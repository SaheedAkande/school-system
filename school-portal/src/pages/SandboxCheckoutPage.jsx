import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { request, sendJson } from "../lib/api.js";
 
// THIS PAGE PLAYS THE PART OF THE PAYMENT PROVIDER. A real provider has its own
// secure page, so a parent's card details never reach our system. Here we just
// offer two buttons, to try the flow without real money.
export default function SandboxCheckoutPage() {
  const { reference } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const paymentId = new URLSearchParams(window.location.search).get("payment");
 
  async function finish(outcome) {
    try {
      setError("");
      await request("/api/sandbox/complete", sendJson("POST", { reference, outcome }));
      navigate("/payments/" + paymentId + "/result");
    } catch (err) {
      setError(err.message);
    }
  }
 
  return (
    <main className="login-wrap">
      <div className="card login-card">
        <h2>Sandbox payment page</h2>
        <p className="note">
          This pretends to be your payment provider. No real money moves. In a real system this page
          belongs to the provider.
        </p>
        <button className="button solid" onClick={() => finish("succeeded")}>
          Pay successfully
        </button>
        <button className="button" onClick={() => finish("failed")}>
          Make the payment fail
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}