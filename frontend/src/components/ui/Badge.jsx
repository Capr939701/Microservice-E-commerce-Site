const TONE_CLASS = {
  neutral: "ui-badge--neutral",
  primary: "ui-badge--primary",
  success: "ui-badge--success",
  warning: "ui-badge--warning",
  danger: "ui-badge--danger",
};

export function Badge({ tone = "neutral", className = "", children, ...props }) {
  const classes = ["ui-badge", TONE_CLASS[tone] || TONE_CLASS.neutral, className]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} {...props}>
      {children}
    </span>
  );
}
