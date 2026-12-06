import { Loader2 } from "lucide-react";

const VARIANT_CLASS = {
  primary: "ui-btn--primary",
  secondary: "ui-btn--secondary",
  outline: "ui-btn--secondary",
  ghost: "ui-btn--ghost",
  danger: "ui-btn--danger",
};

const SIZE_CLASS = {
  sm: "ui-btn--sm",
  md: "ui-btn--md",
  lg: "ui-btn--lg",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  disabled = false,
  type = "button",
  className = "",
  children,
  ...props
}) {
  const classes = [
    "ui-btn",
    VARIANT_CLASS[variant] || VARIANT_CLASS.primary,
    SIZE_CLASS[size] || SIZE_CLASS.md,
    fullWidth ? "ui-btn--full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="ui-spin" size={16} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}
