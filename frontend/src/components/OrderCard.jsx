import { Link } from "react-router-dom";

function formatPrice(amount) {
  return `₹${Number(amount).toFixed(2)}`;
}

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

  return (
    <article className="card order-card">
      <div className="order-header">
        <div>
          <h3>Order #{order.id}</h3>
          <span className="muted">
            {subtitle || new Date(order.created_at).toLocaleString()}
          </span>
        </div>
        <span className={`status-badge status-${order.status.toLowerCase()}`}>
          {order.status}
        </span>
      </div>

      <ul className="line-list">
        {order.items.map((item) => (
          <li key={`${order.id}-${item.product_id}`} className="line-row">
            <span>
              {item.name} × {item.qty} ({formatPrice(item.unit_price)} each)
            </span>
            <span>{formatPrice(item.line_total)}</span>
          </li>
        ))}
      </ul>

      <div className="order-footer">
        <strong>Total: {formatPrice(order.total)}</strong>

        {order.status === "PENDING" && (
          <div className="pending-payment">
            <span className="muted">Order placed, awaiting payment</span>
            {canRetryVerify ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isBusy}
                onClick={onRetryVerify}
              >
                {payingOrderId === order.id ? "Verifying..." : "Retry verification"}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isBusy}
                onClick={() => onPay(order)}
              >
                {payingOrderId === order.id ? "Processing..." : "Pay"}
              </button>
            )}
          </div>
        )}

        {order.status === "FAILED" && (
          <div className="failed-payment">
            <span className="failed-text">Payment failed, items were released</span>
            <Link to="/shop" className="btn btn-sm btn-outline">
              Back to Shop
            </Link>
          </div>
        )}

        {extraActions}
      </div>
    </article>
  );
}
