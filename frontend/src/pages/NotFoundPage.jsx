import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { EmptyState } from "../components/ui";
import { useAuth } from "../context/AuthContext";

export function NotFoundPage() {
  const { isAuthenticated, role } = useAuth();
  const homePath = isAuthenticated && role === "admin" ? "/admin" : "/shop";

  return (
    <EmptyState
      icon={Compass}
      title="404 — Page not found"
      description="The page you requested does not exist or may have moved."
      action={
        <Link to={homePath} className="ui-btn ui-btn--primary ui-btn--md">
          {isAuthenticated && role === "admin" ? "Back to Dashboard" : "Back to Shop"}
        </Link>
      }
    />
  );
}
