import { useCallback, useEffect, useMemo, useState } from "react";
import { Package } from "lucide-react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";
import { Badge, Button, Card, EmptyState, TableSkeleton } from "../../components/ui";
import { formatPrice } from "../../utils/format";

const STATUS_FILTERS = ["ALL", "PENDING", "CONFIRMED", "FAILED", "CANCELLED"];

const STATUS_TONE = {
  PENDING: "warning",
  CONFIRMED: "success",
  FAILED: "danger",
  CANCELLED: "neutral",
};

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
        <label className="filter-control" htmlFor="admin-orders-status">
          <span className="muted small-text">Status</span>
          <select
            id="admin-orders-status"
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
        <TableSkeleton rows={5} />
      ) : error ? (
        <EmptyState
          icon={Package}
          title="Orders could not be loaded"
          action={
            <Button variant="secondary" onClick={loadOrders}>
              Retry
            </Button>
          }
        />
      ) : visibleOrders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No matching orders"
          description={
            statusFilter === "ALL"
              ? "No orders have been placed yet."
              : `No orders in status ${statusFilter}.`
          }
        />
      ) : (
        <Card className="table-wrap" padded={false}>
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
                    <Badge
                      tone={STATUS_TONE[order.status] || "neutral"}
                      className={`status-badge status-${order.status.toLowerCase()}`}
                    >
                      {order.status}
                    </Badge>
                  </td>
                  <td>{new Date(order.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </section>
  );
}
