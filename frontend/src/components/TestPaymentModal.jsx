import { useState } from "react";
import { api } from "../api/client";

function formatRupeesFromPaise(amountPaise) {
  return `₹${(Number(amountPaise) / 100).toFixed(2)}`;
}

export function TestPaymentModal({ payment, onComplete, onCancel, onError }) {
  const [submitting, setSubmitting] = useState(false);

  if (!payment) return null;

  async function handleSimulate(outcome) {
    setSubmitting(true);
    try {
      const sim = await api.simulateMockPayment(payment.payment_id, outcome);
      onComplete({
        provider_order_id: sim.provider_order_id,
        provider_payment_id: sim.provider_payment_id,
        signature: sim.signature,
      });
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mock-pay-title">
      <div className="card modal-card">
        <div className="modal-header">
          <h2 id="mock-pay-title">Test payment</h2>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Close payment modal"
          >
            Cancel
          </button>
        </div>

        <p className="muted">
          Simulated checkout for <strong>Order #{payment.order_id}</strong>
        </p>

        <div className="modal-summary">
          <span>Amount</span>
          <strong>{formatRupeesFromPaise(payment.amount)}</strong>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={() => handleSimulate("success")}
          >
            {submitting ? "Processing..." : "Pay successfully"}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={submitting}
            onClick={() => handleSimulate("failure")}
          >
            Simulate failure
          </button>
        </div>
      </div>
    </div>
  );
}
