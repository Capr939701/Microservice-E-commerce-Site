import { useEffect, useState } from "react";
import { checkHealth } from "../api/client";

export const MONITORED_SERVICES = [
  { key: "gateway", label: "Gateway", path: "/health" },
  { key: "products", label: "Products", path: "/products/health" },
  { key: "cart", label: "Cart", path: "/cart/health" },
  { key: "order", label: "Orders", path: "/orders/health" },
  { key: "payment", label: "Payment", path: "/payments/health" },
];

const STATUS_REFRESH_EVENT = "ecommerce:refresh-status";

export function triggerStatusRefresh() {
  window.dispatchEvent(new Event(STATUS_REFRESH_EVENT));
}

export function useServiceStatuses(pollMs = 5000) {
  const [statuses, setStatuses] = useState({});

  useEffect(() => {
    let active = true;

    async function poll() {
      const results = await Promise.all(
        MONITORED_SERVICES.map(async (svc) => [svc.key, await checkHealth(svc.path)])
      );
      if (active) {
        setStatuses(Object.fromEntries(results));
      }
    }

    poll();
    const id = setInterval(poll, pollMs);
    window.addEventListener(STATUS_REFRESH_EVENT, poll);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener(STATUS_REFRESH_EVENT, poll);
    };
  }, [pollMs]);

  return statuses;
}
