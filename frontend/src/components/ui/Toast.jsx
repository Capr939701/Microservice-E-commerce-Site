import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

const TONE_ICON = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
  info: Info,
};

export function Toast({ toast, onDismiss }) {
  const tone = toast.tone || "info";
  const Icon = TONE_ICON[tone] || Info;

  return (
    <div className={`ui-toast ui-toast--${tone}`} role="status">
      <Icon size={18} className="ui-toast-icon" aria-hidden="true" />
      <span className="ui-toast-message">{toast.message}</span>
      <button
        type="button"
        className="ui-toast-close"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastViewport({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;
  return (
    <div className="ui-toast-viewport" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
