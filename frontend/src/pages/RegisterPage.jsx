import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Banner } from "../components/Banner";
import { Button, Card } from "../components/ui";
import { useAuth } from "../context/AuthContext";

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(email.trim(), password);
      navigate("/shop", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-wrapper">
      <Card className="auth-card">
        <h1>Create account</h1>
        <p className="muted">Register a customer account to start shopping.</p>
        <div style={{ marginTop: "var(--space-4)" }}>
          <Banner
            variant={error?.isServiceUnavailable ? "warning" : "error"}
            title={error?.isServiceUnavailable ? "Service unavailable" : "Registration failed"}
            message={error?.message}
          />
        </div>
        <form onSubmit={handleSubmit} className="form">
          <label className="field" htmlFor="register-email">
            <span>Email</span>
            <input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label className="field" htmlFor="register-password">
            <span>Password (8–72 characters)</span>
            <input
              id="register-password"
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            {submitting ? "Creating account..." : "Register & sign in"}
          </Button>
        </form>
        <p className="auth-footer muted">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </Card>
    </section>
  );
}
