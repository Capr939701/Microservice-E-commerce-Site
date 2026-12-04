import { MONITORED_SERVICES, useServiceStatuses } from "../hooks/useServiceStatuses";

export function ServiceStatusDots() {
  const statuses = useServiceStatuses();

  return (
    <div className="status-items">
      {MONITORED_SERVICES.map((svc) => {
        const up = statuses[svc.key];
        const stateClass = up === undefined ? "pending" : up ? "up" : "down";
        const stateText = up === undefined ? "checking" : up ? "online" : "offline";
        return (
          <span
            key={svc.key}
            className="status-pill"
            title={`${svc.label}: ${stateText}`}
          >
            <span className={`dot dot-${stateClass}`} aria-hidden="true" />
            {svc.label}
          </span>
        );
      })}
    </div>
  );
}
