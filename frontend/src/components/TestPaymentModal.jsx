import { useState } from "react";
import { api } from "../api/client";
import { Button } from "./ui/Button";
import { Modal } from "./ui/Modal";

function formatRupeesFromPaise(amountPaise) {
  return `₹${(Number(amountPaise) / 100).toFixed(2)}`;
}

export function TestPaymentModal({ payment, onComplete, onCancel, onError }) {
  const [submitting, setSubmitting] = useState(false);

  async function handleSimulate(outcome) {
    if (!payment) return;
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
    <Modal
      open={Boolean(payment)}
      title="Test payment"
      titleId="mock-pay-title"
      onClose={onCancel}
      preventClose={submitting}
    >
      {payment && (
        <>
          <p className="muted">
            Simulated checkout for <strong>Order #{payment.order_id}</strong>
          </p>

          <div className="modal-summary">
            <span>Amount</span>
            <strong>{formatRupeesFromPaise(payment.amount)}</strong>
          </div>

          <div className="modal-actions">
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={submitting}
              onClick={() => handleSimulate("failure")}
            >
              Simulate failure
            </Button>
            <Button
              variant="primary"
              disabled={submitting}
              loading={submitting}
              onClick={() => handleSimulate("success")}
            >
              {submitting ? "Processing..." : "Pay successfully"}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
