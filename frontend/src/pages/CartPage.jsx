import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { OrderCard } from "../components/OrderCard";
import { TestPaymentModal } from "../components/TestPaymentModal";
import { usePaymentFlow } from "../hooks/usePaymentFlow";

function formatPrice(amount) {
  return `₹${Number(amount).toFixed(2)}`;
}

export function CartPage() {
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busyProductId, setBusyProductId] = useState(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);

  const {
    payingOrderId,
    pendingVerification,
    paymentBanner,
    startPayment,
    retryVerification,
    modalProps,
  } = usePaymentFlow({
    onOrderUpdated: (updated) => setPlacedOrder(updated),
  });

  const loadCart = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getCart();
      setCart(data);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  async function handleQtyChange(productId, nextQty) {
    if (nextQty < 1) return;
    setActionError(null);
    setBusyProductId(productId);
    try {
      const updated = await api.updateCartItem(productId, nextQty);
      setCart(updated);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleRemove(productId) {
    setActionError(null);
    setBusyProductId(productId);
    try {
      const updated = await api.removeCartItem(productId);
      setCart(updated);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleCheckout() {
    setActionError(null);
    setCheckingOut(true);
    try {
      const order = await api.createOrder();
      setPlacedOrder(order);
    } catch (err) {
      setActionError(err);
    } finally {
      setCheckingOut(false);
    }
  }

  if (placedOrder) {
    return (
      <section>
        <div className="page-header">
          <div>
            <h1>Checkout</h1>
            <p className="muted">Complete payment to confirm your order.</p>
          </div>
        </div>

        <Banner
          variant={paymentBanner?.variant}
          title={paymentBanner?.title}
          message={paymentBanner?.message}
        />

        <OrderCard
          order={placedOrder}
          subtitle="Live prices verified at checkout"
          payingOrderId={payingOrderId}
          pendingVerification={pendingVerification}
          onPay={startPayment}
          onRetryVerify={retryVerification}
          extraActions={
            <Link to="/orders" className="btn btn-sm btn-outline">
              View all orders
            </Link>
          }
        />
        <TestPaymentModal {...modalProps} />
      </section>
    );
  }

  const items = cart?.items || [];

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Your Cart</h1>
          <p className="muted">
            Snapshotted prices are shown here; live price and stock are re-checked at checkout.
          </p>
        </div>
      </div>

      <Banner
        variant={loadError?.isServiceUnavailable ? "warning" : "error"}
        title={loadError?.isServiceUnavailable ? "Cart unavailable" : "Could not load cart"}
        message={loadError?.message}
        onRetry={loadCart}
      />

      <Banner
        variant={actionError?.isServiceUnavailable ? "warning" : "error"}
        title={actionError?.isServiceUnavailable ? "Service unavailable" : "Action failed"}
        message={actionError?.message}
      />

      {loading ? (
        <div className="state-box">Loading your cart...</div>
      ) : loadError ? (
        <div className="empty-card">
          <h3>Cart could not be loaded</h3>
          <p className="muted">Please retry once the Cart service is back online.</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-card">
          <h3>Your cart is empty</h3>
          <p className="muted">Add products from the shop before checking out.</p>
          <Link to="/shop" className="btn btn-primary">
            Browse Shop
          </Link>
        </div>
      ) : (
        <div className="card">
          <div className="cart-list">
            {items.map((item) => {
              const busy = busyProductId === item.product_id;
              return (
                <div key={item.product_id} className="cart-row">
                  <div className="cart-info">
                    <strong>{item.name}</strong>
                    <span className="muted">{formatPrice(item.unit_price)} each</span>
                  </div>
                  <div className="cart-controls">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={busy || item.qty <= 1}
                      onClick={() => handleQtyChange(item.product_id, item.qty - 1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      −
                    </button>
                    <span className="qty-value">{item.qty}</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={busy}
                      onClick={() => handleQtyChange(item.product_id, item.qty + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      +
                    </button>
                  </div>
                  <div className="cart-line-total">{formatPrice(item.line_total)}</div>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={busy}
                    onClick={() => handleRemove(item.product_id)}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>

          <div className="cart-summary">
            <div>
              <span className="muted">{cart.item_count} item(s)</span>
              <div className="summary-total">Total: {formatPrice(cart.total)}</div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkingOut}
              onClick={handleCheckout}
            >
              {checkingOut ? "Placing order..." : "Checkout"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
