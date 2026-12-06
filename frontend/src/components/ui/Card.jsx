export function Card({
  as: Component = "div",
  hoverable = false,
  padded = true,
  className = "",
  children,
  ...props
}) {
  const classes = [
    "ui-card",
    hoverable ? "ui-card--hoverable" : "",
    padded ? "ui-card--padded" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Component className={classes} {...props}>
      {children}
    </Component>
  );
}
