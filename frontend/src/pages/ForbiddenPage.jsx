import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "../components/ui";

export function ForbiddenPage() {
  return (
    <EmptyState
      icon={ShieldAlert}
      title="403 — Access denied"
      description="You don't have permission to view this page."
      action={
        <Link to="/shop" className="ui-btn ui-btn--primary ui-btn--md">
          Go to Shop
        </Link>
      }
    />
  );
}
