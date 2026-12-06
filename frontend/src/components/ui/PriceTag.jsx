import { formatPrice } from "../../utils/format";

export function PriceTag({ amount, size = "md", className = "" }) {
  return (
    <span className={`price-tag price-tag--${size} ${className}`.trim()}>
      {formatPrice(amount)}
    </span>
  );
}
