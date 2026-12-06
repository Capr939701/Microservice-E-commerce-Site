import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { OrderCard } from "../components/OrderCard";
import { TestPaymentModal } from "../components/TestPaymentModal";
import {
  Button,
  Card,
  CartSkeleton,
  EmptyState,
  PriceTag,
  ProductImage,
  QuantityStepper,
} from "../components/ui";
import { useCart } from "../context/CartContext";
import { usePaymentFlow } from "../hooks/usePaymentFlow";
import { formatPrice } from "../utils/format";

export function CartPage() {
  const { setCartData, updateItemQty, removeItem, refreshCart, clearLocalCart } = useCart();
  const [cart, setCart] = useState(null);
  const [productImages, setProductImages] = useState({});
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
    onOrderUpdated: (updated) => {
      setPlacedOrder(updated);
      if (updated?.status === "CONFIRMED") {
        clearLocalCart();
        refreshCart();
      }
    },
  });

  const loadCart = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getCart();
      setCart(data);
      setCartData(data);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [setCartData]);

  useEffect(() => {
    loadCart();
    api
      .getProducts()
      .then((list) => {
        if (!Array.isArray(list)) return;
        const map = {};
        for (const p of list) {
          if (p.image_url) map[p.id] = p.image_url;
        }
        setProductImages(map);
      })
      .catch(() => {
        // Products may be down while Cart stays usable
      });
  }, [loadCart]);

  async function handleQtyChange(productId, nextQty) {
    if (nextQty < 1) return;
    setActionError(null);
    setBusyProductId(productId);
    try {
      const updated = await updateItemQty(productId, nextQty);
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
      const updated = await removeItem(productId);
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
            <Link to="/orders" className="ui-btn ui-btn--secondary ui-btn--sm">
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
        <CartSkeleton />
      ) : loadError ? (
        <EmptyState
          icon={ShoppingBag}
          title="Cart could not be loaded"
          description="Please retry once the Cart service is back online."
          action={
            <Button variant="secondary" onClick={loadCart}>
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Add products from the shop before checking out."
          action={
            <Link to="/shop" className="ui-btn ui-btn--primary ui-btn--md">
              Browse Shop
            </Link>
          }
        />
      ) : (
        <div className="cart-layout">
          <Card className="cart-items-panel" padded={false}>
            <div className="cart-list">
              {items.map((item) => {
                const busy = busyProductId === item.product_id;
                return (
                  <div key={item.product_id} className="cart-row">
                    <Link
                      to={`/product/${item.product_id}`}
                      className="cart-thumb-link"
                      aria-label={item.name}
                    >
                      <ProductImage
                        src={item.image_url || productImages[item.product_id]}
                        name={item.name}
                        size="thumb"
                      />
                    </Link>

                    <div className="cart-info">
                      <Link to={`/product/${item.product_id}`} className="cart-item-title">
                        {item.name}
                      </Link>
                      <span className="muted small-text">{formatPrice(item.unit_price)} each</span>
                    </div>

                    <div className="cart-row-actions">
                      <QuantityStepper
                        size="sm"
                        value={item.qty}
                        min={1}
                        max={99}
                        disabled={busy}
                        onChange={(nextQty) => handleQtyChange(item.product_id, nextQty)}
                        itemName={item.name}
                      />

                      <div className="cart-line-total">
                        <PriceTag amount={item.line_total} size="md" />
                      </div>

                      <button
                        type="button"
                        className="ui-icon-btn ui-icon-btn--danger"
                        disabled={busy}
                        onClick={() => handleRemove(item.product_id)}
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="cart-summary-panel" as="aside" aria-label="Order summary">
            <h2>Order summary</h2>
            <div className="summary-rows">
              <div className="summary-row">
                <span className="muted">Items</span>
                <span>{cart.item_count}</span>
              </div>
              <div className="summary-row summary-row--total">
                <span>Subtotal</span>
                <PriceTag amount={cart.total} size="lg" />
              </div>
            </div>
            <p className="muted small-text summary-note">
              Taxes and delivery calculated at checkout.
            </p>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={checkingOut}
              disabled={checkingOut}
              onClick={handleCheckout}
            >
              {checkingOut ? "Placing order..." : "Checkout"}
            </Button>
          </Card>
        </div>
      )}
    </section>
  );
}
