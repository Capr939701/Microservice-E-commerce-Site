import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";
import { ServiceStatusDots } from "../../components/ServiceStatusDots";
import { Badge, Button, Card, TableSkeleton } from "../../components/ui";

const ORDER_STATUSES = ["PENDING", "CONFIRMED", "FAILED", "CANCELLED"];

const STATUS_TONE = {
  PENDING: "warning",
  CONFIRMED: "success",
  FAILED: "danger",
  CANCELLED: "neutral",
};

export function AdminDashboardPage() {
  const [products, setProducts] = useState(null);
  const [orders, setOrders] = useState(null);
  const [productsError, setProductsError] = useState(null);
  const [ordersError, setOrdersError] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setProductsError(null);
    setOrdersError(null);
    const [prodRes, ordRes] = await Promise.allSettled([
      api.getProducts(),
      api.getAdminOrders(),
    ]);

    if (prodRes.status === "fulfilled") {
      setProducts(Array.isArray(prodRes.value) ? prodRes.value : []);
    } else {
      setProductsError(prodRes.reason);
    }

    if (ordRes.status === "fulfilled") {
      setOrders(Array.isArray(ordRes.value) ? ordRes.value : []);
    } else {
      setOrdersError(ordRes.reason);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const lowStock = (products || []).filter((p) => p.stock < 10);
  const statusCounts = ORDER_STATUSES.reduce((acc, s) => {
    acc[s] = (orders || []).filter((o) => o.status === s).length;
    return acc;
  }, {});

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Admin Dashboard</h1>
          <p className="muted">Inventory health, order totals, and live service status.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadDashboard}>
          <span className="btn-inline-content">
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </span>
        </Button>
      </div>

      <Banner
        variant={productsError?.isServiceUnavailable ? "warning" : "error"}
        title="Products"
        message={productsError?.message}
      />
      <Banner
        variant={ordersError?.isServiceUnavailable ? "warning" : "error"}
        title="Orders"
        message={ordersError?.message}
      />

      {loading ? (
        <TableSkeleton rows={5} />
      ) : (
        <div className="dashboard-stack">
          <div className="stats-grid">
            <Card className="stat-card">
              <span className="muted small-text">Total products</span>
              <strong className="stat-value">
                {products ? products.length : "—"}
              </strong>
              <Link to="/admin/products" className="stat-link">
                Manage products
              </Link>
            </Card>

            <Card className="stat-card">
              <span className="muted small-text">Low-stock items (&lt; 10)</span>
              <strong className={`stat-value ${lowStock.length > 0 ? "text-warn" : ""}`}>
                {products ? lowStock.length : "—"}
              </strong>
              <Link to="/admin/products" className="stat-link">
                Review stock
              </Link>
            </Card>

            <Card className="stat-card">
              <span className="muted small-text">Total orders</span>
              <strong className="stat-value">
                {orders ? orders.length : "—"}
              </strong>
              <Link to="/admin/orders" className="stat-link">
                View all orders
              </Link>
            </Card>
          </div>

          <div className="dashboard-panels">
            <Card>
              <h2>Orders by status</h2>
              {orders ? (
                <div className="status-breakdown">
                  {ORDER_STATUSES.map((status) => (
                    <div key={status} className="breakdown-row">
                      <Badge
                        tone={STATUS_TONE[status] || "neutral"}
                        className={`status-badge status-${status.toLowerCase()}`}
                      >
                        {status}
                      </Badge>
                      <strong>{statusCounts[status]}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">Orders data unavailable.</p>
              )}
            </Card>

            <Card>
              <h2>Low-stock items</h2>
              {!products ? (
                <p className="muted">Products data unavailable.</p>
              ) : lowStock.length === 0 ? (
                <p className="muted">All products have 10 or more units in stock.</p>
              ) : (
                <ul className="line-list">
                  {lowStock.map((p) => (
                    <li key={p.id} className="line-row">
                      <span>{p.name}</span>
                      <Badge tone={p.stock <= 0 ? "danger" : "warning"}>
                        {p.stock <= 0 ? "Out of stock" : `${p.stock} left`}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <h2>Service status</h2>
            <ServiceStatusDots />
          </Card>
        </div>
      )}
    </section>
  );
}
