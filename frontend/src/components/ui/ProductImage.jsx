import { useEffect, useState } from "react";
import { getProductPlaceholder } from "../../utils/format";

export function ProductImage({
  src,
  name,
  size = "card",
  lazy = true,
  className = "",
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = typeof src === "string" ? src.trim() : "";
  const showImage = Boolean(cleanSrc) && !failed;
  const placeholder = getProductPlaceholder(name);

  return (
    <div className={`product-media product-media--${size} ${className}`.trim()}>
      {showImage ? (
        <img
          src={cleanSrc}
          alt={name || "Product image"}
          loading={lazy ? "lazy" : undefined}
          className="product-media-img"
          onError={() => setFailed(true)}
        />
      ) : (
        <div
          className="product-media-placeholder"
          style={{ background: placeholder.background, color: placeholder.color }}
          role="img"
          aria-label={name || "Product image"}
        >
          <span>{placeholder.initial}</span>
        </div>
      )}
    </div>
  );
}
