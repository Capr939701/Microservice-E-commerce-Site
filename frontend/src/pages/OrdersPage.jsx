import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { OrderCard } from "../components/OrderCard";
import { TestPaymentModal } from "../components/TestPaymentModal";
import { Button, EmptyState, OrdersSkeleton } from "../components/ui";
import { useCart } from "../context/CartContext";
import { usePaymentFlow } from "../hooks/usePaymentFlow";

export function OrdersPage() {
  const { refreshCart } = useCart();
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
      if (updated?.status === "CONFIRMED") {
        refreshCart();
      }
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
        <OrdersSkeleton count={3} />
      ) : error ? (
        <EmptyState
          icon={Package}
          title="Orders could not be loaded"
          description="Please try again shortly."
          action={
            <Button variant="secondary" onClick={loadOrders}>
              Retry
            </Button>
          }
        />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders yet"
          description="Place your first order from your cart."
          action={
            <Link to="/shop" className="ui-btn ui-btn--primary ui-btn--md">
              Go to Shop
            </Link>
          }
        />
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
