import { MONITORED_SERVICES, useServiceStatuses } from "../hooks/useServiceStatuses";

const STATE_LABELS = {
  up: "online",
  degraded: "degraded (dependency breaker open)",
  down: "offline",
};

export function ServiceStatusDots() {
  const statuses = useServiceStatuses();

  return (
    <div className="status-items">
      {MONITORED_SERVICES.map((svc) => {
        const state = statuses[svc.key] || "pending";
        const stateText = STATE_LABELS[state] || "checking";
        return (
          <span
            key={svc.key}
            className="status-pill"
            title={`${svc.label}: ${stateText}`}
          >
            <span className={`dot dot-${state}`} aria-hidden="true" />
            {svc.label}
          </span>
        );
      })}
    </div>
  );
}
