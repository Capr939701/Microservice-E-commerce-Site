import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import { getStockState } from "../utils/format";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { PriceTag } from "./ui/PriceTag";
import { ProductImage } from "./ui/ProductImage";

export function ProductCard({ product, adding, onAddToCart }) {
  const stockState = getStockState(product.stock);

  return (
    <Card as="article" hoverable padded={false} className="product-card">
      <Link to={`/product/${product.id}`} className="product-card-media-link" aria-label={product.name}>
        <ProductImage src={product.image_url} name={product.name} size="card" lazy />
      </Link>

      <div className="product-card-body">
        <div className="product-card-meta">
          <Link to={`/product/${product.id}`} className="product-title-link">
            <h3 className="product-title line-clamp-2">{product.name}</h3>
          </Link>

          {stockState.showBadge && (
            <Badge
              tone={stockState.tone}
              className={`stock-badge ${stockState.outOfStock ? "out" : "low"}`}
            >
              {stockState.label}
            </Badge>
          )}
        </div>

        <p className="muted product-desc line-clamp-2">
          {product.description || "No description provided."}
        </p>

        <div className="product-card-footer">
          <PriceTag amount={product.price} size="lg" />
          <Button
            variant="primary"
            size="sm"
            loading={adding}
            disabled={stockState.outOfStock || adding}
            onClick={() => onAddToCart(product)}
          >
            {adding ? (
              "Adding..."
            ) : stockState.outOfStock ? (
              "Out of stock"
            ) : (
              <span className="btn-inline-content">
                <ShoppingCart size={15} aria-hidden="true" />
                <span>Add to cart</span>
              </span>
            )}
          </Button>
        </div>
      </div>
    </Card>
  );
}
