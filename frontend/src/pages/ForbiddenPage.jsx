import { Link } from "react-router-dom";

export function ForbiddenPage() {
  return (
    <section className="empty-card">
      <h1>403 — Access denied</h1>
      <p className="muted">You don't have permission to view this page.</p>
      <Link to="/shop" className="btn btn-primary">
        Go to Shop
      </Link>
    </section>
  );
}
