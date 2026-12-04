import { ServiceStatusDots } from "./ServiceStatusDots";

export function SystemStatusFooter() {
  return (
    <footer className="status-footer">
      <div className="container status-strip">
        <span className="status-label">System status</span>
        <ServiceStatusDots />
      </div>
    </footer>
  );
}
