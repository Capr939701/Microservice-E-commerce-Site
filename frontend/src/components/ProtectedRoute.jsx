import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ForbiddenPage } from "../pages/ForbiddenPage";

// Role-based routing is UX only; backend services enforce authorization on every endpoint.
export function ProtectedRoute({ children, requiredRole }) {
  const { isAuthenticated, role } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requiredRole && role !== requiredRole) {
    return <ForbiddenPage />;
  }

  return children;
}
