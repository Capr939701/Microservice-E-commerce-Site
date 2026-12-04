import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";

const STATUS_FILTERS = ["ALL", "PENDING", "CONFIRMED", "FAILED", "CANCELLED"];

function formatPrice(amount) {
  return `₹${Number(amount).toFixed(2)}`;
}

export function AdminOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminOrders();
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

  const visibleOrders = useMemo(() => {
    const sorted = [...orders].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id
    );
    if (statusFilter === "ALL") return sorted;
    return sorted.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>All Orders</h1>
          <p className="muted">Newest orders across all customers.</p>
        </div>
        <label className="filter-control">
          <span className="muted">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter orders by status"
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Banner
        variant={error?.isServiceUnavailable ? "warning" : "error"}
        title={error?.isServiceUnavailable ? "Orders unavailable" : "Could not load orders"}
        message={error?.message}
        onRetry={loadOrders}
      />

      {loading ? (
        <div className="state-box">Loading orders...</div>
      ) : error ? (
        <div className="empty-card">
          <h3>Orders could not be loaded</h3>
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="empty-card">
          <h3>No matching orders</h3>
          <p className="muted">
            {statusFilter === "ALL"
              ? "No orders have been placed yet."
              : `No orders in status ${statusFilter}.`}
          </p>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>User ID</th>
                <th>Total</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <strong>#{order.id}</strong>
                    <div className="muted small-text">
                      {order.items.map((i) => `${i.name} ×${i.qty}`).join(", ")}
                    </div>
                  </td>
                  <td>User #{order.user_id}</td>
                  <td>{formatPrice(order.total)}</td>
                  <td>
                    <span className={`status-badge status-${order.status.toLowerCase()}`}>
                      {order.status}
                    </span>
                  </td>
                  <td>{new Date(order.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
