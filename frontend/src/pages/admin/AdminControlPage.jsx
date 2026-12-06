import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "../../api/client";
import { Banner } from "../../components/Banner";
import { Badge, Button, Card, TableSkeleton } from "../../components/ui";
import { triggerStatusRefresh } from "../../hooks/useServiceStatuses";

export function AdminControlPage() {
  const [services, setServices] = useState([]);
  const [log, setLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [svcData, logData] = await Promise.all([
        api.getControlServices(),
        api.getControlLog(),
      ]);
      setServices(Array.isArray(svcData) ? svcData : []);
      setLog(Array.isArray(logData) ? logData : []);
    } catch (err) {
      setError(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const id = setInterval(() => loadData({ silent: true }), 3000);
    return () => clearInterval(id);
  }, [loadData]);

  async function handleAction(name, action) {
    setActionError(null);
    setBusyKey(`${name}:${action}`);
    try {
      await api.controlService(name, action);
      await loadData({ silent: true });
      triggerStatusRefresh();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Failure Control Panel</h1>
          <p className="muted">
            Demo-only container control for <code>auth</code>, <code>products</code>,{" "}
            <code>cart</code>, <code>order</code>, and <code>payment</code> (auto-refreshes every 3s).
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => loadData()}>
          <span className="btn-inline-content">
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </span>
        </Button>
      </div>

      <Card className="demo-callout">
        <h2>Demo scenario</h2>
        <p className="muted">
          1. Click <strong>Stop</strong> on <code>products</code> below. Watch the footer dot
          for Products turn red while Cart and Orders stay green (or amber once Cart&apos;s
          circuit breaker opens after 5 failed add/update attempts). 2. Visit{" "}
          <strong>Shop</strong> to see the friendly 503 banner, while <strong>Cart</strong>{" "}
          and <strong>Orders</strong> still work. 3. Click <strong>Start</strong> on{" "}
          <code>products</code> to recover without restarting other services.
        </p>
      </Card>

      <Banner
        variant={error?.isServiceUnavailable ? "warning" : "error"}
        title="Control service error"
        message={error?.message}
        onRetry={() => loadData()}
      />
      <Banner
        variant={actionError?.isServiceUnavailable ? "warning" : "error"}
        title="Action failed"
        message={actionError?.message}
      />

      {loading ? (
        <TableSkeleton rows={5} />
      ) : (
        <>
          <Card className="table-wrap" padded={false}>
            <div className="table-header-pad">
              <h2>Controllable services</h2>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>State</th>
                  <th>Health</th>
                  <th>Replicas</th>
                  <th>Uptime</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => {
                  const isRunning = svc.state === "running";
                  return (
                    <tr key={svc.name}>
                      <td>
                        <strong>{svc.name}</strong>
                      </td>
                      <td>
                        <Badge
                          tone={isRunning ? "success" : "danger"}
                          className={`status-badge ${isRunning ? "status-confirmed" : "status-failed"}`}
                        >
                          {svc.state}
                        </Badge>
                      </td>
                      <td>{svc.health}</td>
                      <td>{svc.replicas}</td>
                      <td>{svc.uptime}</td>
                      <td className="table-actions">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={Boolean(busyKey) || !isRunning}
                          loading={busyKey === `${svc.name}:stop`}
                          onClick={() => handleAction(svc.name, "stop")}
                        >
                          {busyKey === `${svc.name}:stop` ? "Stopping..." : "Stop"}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={Boolean(busyKey) || isRunning}
                          loading={busyKey === `${svc.name}:start`}
                          onClick={() => handleAction(svc.name, "start")}
                        >
                          {busyKey === `${svc.name}:start` ? "Starting..." : "Start"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={Boolean(busyKey)}
                          loading={busyKey === `${svc.name}:restart`}
                          onClick={() => handleAction(svc.name, "restart")}
                        >
                          {busyKey === `${svc.name}:restart` ? "Restarting..." : "Restart"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card className="table-wrap" padded={false}>
            <div className="table-header-pad">
              <h2>Recent control actions (last 50)</h2>
            </div>
            {log.length === 0 ? (
              <p className="muted" style={{ padding: "0 var(--space-5) var(--space-5)" }}>
                No control actions recorded yet.
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Who</th>
                    <th>What</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {log.map((entry, idx) => (
                    <tr key={`${entry.when}-${idx}`}>
                      <td>{entry.who}</td>
                      <td>
                        <code>{entry.what}</code>
                      </td>
                      <td>{new Date(entry.when).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
