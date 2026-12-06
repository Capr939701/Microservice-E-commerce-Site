import { Link } from "react-router-dom";
import { formatPrice } from "../utils/format";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";

const STATUS_TONE = {
  PENDING: "warning",
  CONFIRMED: "success",
  FAILED: "danger",
  CANCELLED: "neutral",
};

export function OrderCard({
  order,
  payingOrderId,
  pendingVerification,
  onPay,
  onRetryVerify,
  subtitle,
  extraActions,
}) {
  const isBusy = payingOrderId !== null;
  const canRetryVerify = pendingVerification?.order?.id === order.id;
  const tone = STATUS_TONE[order.status] || "neutral";

  return (
    <Card as="article" className="order-card">
      <div className="order-header">
        <div>
          <h3>Order #{order.id}</h3>
          <span className="muted order-date">
            {subtitle || new Date(order.created_at).toLocaleString()}
          </span>
        </div>
        <Badge tone={tone} className={`status-badge status-${order.status.toLowerCase()}`}>
          {order.status}
        </Badge>
      </div>

      <ul className="line-list">
        {order.items.map((item) => (
          <li key={`${order.id}-${item.product_id}`} className="line-row">
            <span>
              {item.name} × {item.qty}{" "}
              <span className="muted">({formatPrice(item.unit_price)} each)</span>
            </span>
            <span className="line-amount">{formatPrice(item.line_total)}</span>
          </li>
        ))}
      </ul>

      <div className="order-footer">
        <div className="order-total">
          <span className="muted">Total</span>
          <strong>{formatPrice(order.total)}</strong>
        </div>

        <div className="order-actions">
          {order.status === "PENDING" && (
            <div className="pending-payment">
              <span className="muted small-text">Order placed, awaiting payment</span>
              {canRetryVerify ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={isBusy}
                  loading={payingOrderId === order.id}
                  onClick={onRetryVerify}
                >
                  {payingOrderId === order.id ? "Verifying..." : "Retry verification"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={isBusy}
                  loading={payingOrderId === order.id}
                  onClick={() => onPay(order)}
                >
                  {payingOrderId === order.id ? "Processing..." : "Pay"}
                </Button>
              )}
            </div>
          )}

          {order.status === "FAILED" && (
            <div className="failed-payment">
              <span className="failed-text">Payment failed, items were released</span>
              <Link to="/shop" className="ui-btn ui-btn--secondary ui-btn--sm">
                Back to Shop
              </Link>
            </div>
          )}

          {extraActions}
        </div>
      </div>
    </Card>
  );
}
