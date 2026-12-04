import { useEffect, useState } from "react";
import { checkHealth } from "../api/client";

export const MONITORED_SERVICES = [
  { key: "gateway", label: "Gateway", path: "/health" },
  { key: "products", label: "Products", path: "/products/health" },
  { key: "cart", label: "Cart", path: "/cart/health" },
  { key: "order", label: "Orders", path: "/orders/health" },
  { key: "payment", label: "Payment", path: "/payments/health" },
];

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
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pollMs]);

  return statuses;
}
