import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { OrderCard } from "../components/OrderCard";
import { TestPaymentModal } from "../components/TestPaymentModal";
import { usePaymentFlow } from "../hooks/usePaymentFlow";

export function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const {
    payingOrderId,
    pendingVerification,
    paymentBanner,
    startPayment,
    retryVerification,
    modalProps,
  } = usePaymentFlow({
    onOrderUpdated: (updated) => {
      setOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
    },
  });

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getOrders();
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Your Orders</h1>
          <p className="muted">Track your placed orders and complete pending payments.</p>
        </div>
      </div>

      <Banner
        variant={error?.isServiceUnavailable ? "warning" : "error"}
        title={error?.isServiceUnavailable ? "Orders unavailable" : "Could not load orders"}
        message={error?.message}
        onRetry={loadOrders}
      />

      <Banner
        variant={paymentBanner?.variant}
        title={paymentBanner?.title}
        message={paymentBanner?.message}
      />

      {loading ? (
        <div className="state-box">Loading orders...</div>
      ) : error ? (
        <div className="empty-card">
          <h3>Orders could not be loaded</h3>
          <p className="muted">Please try again shortly.</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="empty-card">
          <h3>No orders yet</h3>
          <p className="muted">Place your first order from your cart.</p>
          <Link to="/shop" className="btn btn-primary">
            Go to Shop
          </Link>
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              payingOrderId={payingOrderId}
              pendingVerification={pendingVerification}
              onPay={startPayment}
              onRetryVerify={retryVerification}
            />
          ))}
        </div>
      )}
      <TestPaymentModal {...modalProps} />
    </section>
  );
}
