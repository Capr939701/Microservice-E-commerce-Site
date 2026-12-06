export function Skeleton({ className = "", style, ...props }) {
  return <span className={`ui-skeleton ${className}`.trim()} style={style} aria-hidden="true" {...props} />;
}

export function ProductCardSkeleton() {
  return (
    <div className="ui-card product-card" aria-hidden="true">
      <Skeleton className="product-media-skeleton" />
      <div className="product-card-body">
        <Skeleton style={{ height: "20px", width: "75%" }} />
        <Skeleton style={{ height: "14px", width: "100%" }} />
        <Skeleton style={{ height: "14px", width: "60%" }} />
        <div className="product-card-footer">
          <Skeleton style={{ height: "24px", width: "76px" }} />
          <Skeleton style={{ height: "36px", width: "112px", borderRadius: "var(--radius-md)" }} />
        </div>
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 4 }) {
  return (
    <div className="product-grid" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, idx) => (
        <ProductCardSkeleton key={idx} />
      ))}
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="product-detail-layout ui-card ui-card--padded" aria-busy="true" aria-label="Loading product">
      <Skeleton className="product-detail-media-skeleton" />
      <div className="product-detail-info">
        <Skeleton style={{ height: "32px", width: "70%" }} />
        <Skeleton style={{ height: "28px", width: "120px" }} />
        <Skeleton style={{ height: "16px", width: "100%" }} />
        <Skeleton style={{ height: "16px", width: "88%" }} />
        <Skeleton style={{ height: "44px", width: "220px", marginTop: "var(--space-4)" }} />
      </div>
    </div>
  );
}

export function OrdersSkeleton({ count = 3 }) {
  return (
    <div className="orders-list" aria-busy="true" aria-label="Loading orders">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="ui-card ui-card--padded" aria-hidden="true">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "var(--space-4)" }}>
            <Skeleton style={{ height: "22px", width: "140px" }} />
            <Skeleton style={{ height: "24px", width: "92px", borderRadius: "var(--radius-full)" }} />
          </div>
          <Skeleton style={{ height: "14px", width: "65%", marginBottom: "var(--space-2)" }} />
          <Skeleton style={{ height: "14px", width: "45%", marginBottom: "var(--space-4)" }} />
          <Skeleton style={{ height: "36px", width: "120px" }} />
        </div>
      ))}
    </div>
  );
}

export function CartSkeleton() {
  return (
    <div className="cart-layout" aria-busy="true" aria-label="Loading cart">
      <div className="ui-card ui-card--padded" style={{ display: "grid", gap: "var(--space-4)" }}>
        {[0, 1].map((idx) => (
          <div key={idx} style={{ display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
            <Skeleton style={{ width: "64px", height: "64px", borderRadius: "var(--radius-md)", flexShrink: 0 }} />
            <div style={{ flex: 1, display: "grid", gap: "var(--space-2)" }}>
              <Skeleton style={{ height: "18px", width: "55%" }} />
              <Skeleton style={{ height: "14px", width: "30%" }} />
            </div>
            <Skeleton style={{ height: "36px", width: "108px" }} />
          </div>
        ))}
      </div>
      <div className="ui-card ui-card--padded" style={{ display: "grid", gap: "var(--space-3)", alignSelf: "start" }}>
        <Skeleton style={{ height: "22px", width: "60%" }} />
        <Skeleton style={{ height: "16px", width: "100%" }} />
        <Skeleton style={{ height: "42px", width: "100%", marginTop: "var(--space-2)" }} />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 4 }) {
  return (
    <div className="ui-card ui-card--padded" aria-busy="true" aria-label="Loading data">
      <div style={{ display: "grid", gap: "var(--space-3)" }}>
        {Array.from({ length: rows }).map((_, idx) => (
          <Skeleton key={idx} style={{ height: "28px", width: "100%" }} />
        ))}
      </div>
    </div>
  );
}
