import { Minus, Plus } from "lucide-react";

export function QuantityStepper({
  value,
  min = 1,
  max = Infinity,
  disabled = false,
  onChange,
  itemName = "item",
  size = "md",
}) {
  const canDecrease = !disabled && value > min;
  const canIncrease = !disabled && value < max;

  return (
    <div className={`qty-stepper qty-stepper--${size}`} role="group" aria-label={`Quantity for ${itemName}`}>
      <button
        type="button"
        className="qty-stepper-btn"
        disabled={!canDecrease}
        onClick={() => onChange(Math.max(min, value - 1))}
        aria-label={`Decrease quantity of ${itemName}`}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <span className="qty-stepper-value" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="qty-stepper-btn"
        disabled={!canIncrease}
        onClick={() => onChange(Math.min(max, value + 1))}
        aria-label={`Increase quantity of ${itemName}`}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
