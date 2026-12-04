export function Banner({ variant = "info", title, message, onRetry }) {
  if (!message) return null;
  return (
    <div className={`banner banner-${variant}`} role="alert">
      <div className="banner-content">
        {title && <strong>{title}: </strong>}
        <span>{message}</span>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-outline" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
