export function EmptyState({ icon: Icon, title, description, action, className = "" }) {
  return (
    <div className={`empty-card ${className}`.trim()}>
      {Icon && (
        <div className="empty-icon-wrap" aria-hidden="true">
          <Icon size={26} />
        </div>
      )}
      <h3>{title}</h3>
      {description && <p className="muted empty-desc">{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
