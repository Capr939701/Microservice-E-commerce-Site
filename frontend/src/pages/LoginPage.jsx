import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Banner } from "../components/Banner";
import { Button, Card } from "../components/ui";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedFrom = location.state?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      const target =
        result?.role === "admin"
          ? requestedFrom?.startsWith("/admin")
            ? requestedFrom
            : "/admin"
          : requestedFrom && !requestedFrom.startsWith("/admin")
            ? requestedFrom
            : "/shop";
      navigate(target, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-wrapper">
      <Card className="auth-card">
        <h1>Sign in</h1>
        <p className="muted">Sign in to manage your cart and place orders.</p>
        <div style={{ marginTop: "var(--space-4)" }}>
          <Banner
            variant={error?.isServiceUnavailable ? "warning" : "error"}
            title={error?.isServiceUnavailable ? "Service unavailable" : "Login failed"}
            message={error?.message}
          />
        </div>
        <form onSubmit={handleSubmit} className="form">
          <label className="field" htmlFor="login-email">
            <span>Email</span>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label className="field" htmlFor="login-password">
            <span>Password</span>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>
        <p className="auth-footer muted">
          New here? <Link to="/register">Create an account</Link>
        </p>
      </Card>
    </section>
  );
}
