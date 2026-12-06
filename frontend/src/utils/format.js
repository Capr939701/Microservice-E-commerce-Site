const wholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format an INR price with Intl.NumberFormat("en-IN"), omitting decimals when whole.
 */
export function formatPrice(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    return wholeFormatter.format(0);
  }
  const rounded = Math.round(num * 100) / 100;
  if (Math.abs(rounded - Math.trunc(rounded)) < 1e-9) {
    return wholeFormatter.format(Math.trunc(rounded));
  }
  return decimalFormatter.format(rounded);
}

/**
 * Derive customer-facing stock presentation from available stock count.
 * - >= 10: no badge shown
 * - 1..9: amber "Only N left"
 * - <= 0: danger "Out of stock" + disabled purchase CTA
 */
export function getStockState(stock) {
  const count = Number(stock);
  if (!Number.isFinite(count) || count <= 0) {
    return {
      status: "out",
      label: "Out of stock",
      tone: "danger",
      outOfStock: true,
      lowStock: false,
      showBadge: true,
    };
  }
  if (count < 10) {
    return {
      status: "low",
      label: `Only ${count} left`,
      tone: "warning",
      outOfStock: false,
      lowStock: true,
      showBadge: true,
    };
  }
  return {
    status: "in",
    label: null,
    tone: "success",
    outOfStock: false,
    lowStock: false,
    showBadge: false,
  };
}

const SOFT_GRADIENTS = [
  ["#e0e7ff", "#dbeafe", "#1e3a8a"],
  ["#dcfce7", "#d1fae5", "#065f46"],
  ["#fef3c7", "#ffedd5", "#92400e"],
  ["#f3e8ff", "#e0e7ff", "#5b21b6"],
  ["#cffafe", "#e0f2fe", "#155e75"],
  ["#ffe4e6", "#fce7f3", "#9f1239"],
  ["#f1f5f9", "#e2e8f0", "#334155"],
];

/**
 * Deterministic soft gradient & initial for products missing an image_url.
 */
export function getProductPlaceholder(name) {
  const clean = String(name || "").trim();
  const initial = clean ? clean[0].toUpperCase() : "?";
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const [from, to, ink] = SOFT_GRADIENTS[hash % SOFT_GRADIENTS.length];
  return {
    initial,
    background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
    color: ink,
  };
}
