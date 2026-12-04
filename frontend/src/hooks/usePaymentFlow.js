import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { getPaymentProvider } from "../payments";
import { PaymentCancelledError, registerMockModalOpener } from "../payments/mock";

const PAYMENTS_DOWN_MSG =
  "Payments are temporarily unavailable. Your order is saved; try again shortly.";

export function usePaymentFlow({ onOrderUpdated }) {
  const [payingOrderId, setPayingOrderId] = useState(null);
  const [pendingVerification, setPendingVerification] = useState(null);
  const [paymentBanner, setPaymentBanner] = useState(null);
  const [activeModalPayment, setActiveModalPayment] = useState(null);
  const deferredRef = useRef(null);

  useEffect(() => {
    return registerMockModalOpener((payment) => {
      return new Promise((resolve, reject) => {
        deferredRef.current = { resolve, reject };
        setActiveModalPayment(payment);
      });
    });
  }, []);

  const closeModal = useCallback(() => {
    setActiveModalPayment(null);
    deferredRef.current = null;
  }, []);

  const handleModalComplete = useCallback(
    (payload) => {
      const deferred = deferredRef.current;
      closeModal();
      deferred?.resolve(payload);
    },
    [closeModal]
  );

  const handleModalCancel = useCallback(() => {
    const deferred = deferredRef.current;
    closeModal();
    deferred?.reject(new PaymentCancelledError());
  }, [closeModal]);

  const handleModalError = useCallback(
    (err) => {
      const deferred = deferredRef.current;
      closeModal();
      deferred?.reject(err);
    },
    [closeModal]
  );

  const verifyAndRefresh = useCallback(
    async (order, verificationPayload) => {
      try {
        const result = await api.verifyPayment(verificationPayload);
        setPendingVerification(null);

        let updatedOrder;
        try {
          updatedOrder = await api.getOrder(order.id);
        } catch {
          updatedOrder = {
            ...order,
            status: result.status === "PAID" ? "CONFIRMED" : "FAILED",
          };
        }
        onOrderUpdated(updatedOrder);

        if (result.status === "PAID") {
          setPaymentBanner({
            variant: "success",
            title: "Payment successful",
            message: `Order #${order.id} is confirmed.`,
          });
        } else {
          setPaymentBanner({
            variant: "error",
            title: "Payment failed",
            message: "Payment failed, items were released",
          });
        }
      } catch (err) {
        if (err?.isServiceUnavailable) {
          setPendingVerification({ order, payload: verificationPayload });
          setPaymentBanner({
            variant: "warning",
            title: "Payments unavailable",
            message: PAYMENTS_DOWN_MSG,
          });
          return;
        }
        setPaymentBanner({
          variant: "error",
          title: "Verification failed",
          message: err?.message || "Could not verify payment.",
        });
      }
    },
    [onOrderUpdated]
  );

  const startPayment = useCallback(
    async (order) => {
      setPayingOrderId(order.id);
      setPaymentBanner(null);
      setPendingVerification(null);

      try {
        const payment = await api.createPayment(order.id);
        const provider = getPaymentProvider();
        const verificationPayload = await provider.pay({
          ...payment,
          order_id: order.id,
        });
        await verifyAndRefresh(order, verificationPayload);
      } catch (err) {
        if (err?.cancelled) {
          return;
        }
        if (err?.isServiceUnavailable) {
          setPaymentBanner({
            variant: "warning",
            title: "Payments unavailable",
            message: PAYMENTS_DOWN_MSG,
          });
          return;
        }
        setPaymentBanner({
          variant: "error",
          title: "Payment failed",
          message: err?.message || "Could not initiate payment.",
        });
      } finally {
        setPayingOrderId(null);
      }
    },
    [verifyAndRefresh]
  );

  const retryVerification = useCallback(async () => {
    if (!pendingVerification) return;
    const { order, payload } = pendingVerification;
    setPayingOrderId(order.id);
    setPaymentBanner(null);
    try {
      await verifyAndRefresh(order, payload);
    } finally {
      setPayingOrderId(null);
    }
  }, [pendingVerification, verifyAndRefresh]);

  return {
    payingOrderId,
    pendingVerification,
    paymentBanner,
    startPayment,
    retryVerification,
    modalProps: {
      payment: activeModalPayment,
      onComplete: handleModalComplete,
      onCancel: handleModalCancel,
      onError: handleModalError,
    },
  };
}
