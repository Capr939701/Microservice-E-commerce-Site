import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Button } from "./ui/Button";

const VARIANT_ICON = {
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
  success: CheckCircle2,
};

export function Banner({ variant = "info", title, message, onRetry }) {
  if (!message) return null;
  const Icon = VARIANT_ICON[variant] || Info;

  return (
    <div className={`banner banner-${variant}`} role="alert">
      <div className="banner-body">
        <Icon size={18} className="banner-icon" aria-hidden="true" />
        <div className="banner-content">
          {title && <strong>{title}: </strong>}
          <span>{message}</span>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
