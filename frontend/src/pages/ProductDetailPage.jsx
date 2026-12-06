import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, PackageSearch, ShoppingCart } from "lucide-react";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PriceTag,
  ProductDetailSkeleton,
  ProductImage,
  QuantityStepper,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { getStockState } from "../utils/format";

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { addItemToCart } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [adding, setAdding] = useState(false);

  const loadProduct = useCallback(async () => {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError({ status: 404, message: "Product not found" });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await api.getProduct(numericId);
      setProduct(data);
      setQty(1);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  async function handleAddToCart() {
    if (!product) return;
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/product/${product.id}` } });
      return;
    }
    setActionError(null);
    setAdding(true);
    try {
      await addItemToCart(product.id, qty);
      showToast("Added to cart", { tone: "success" });
    } catch (err) {
      setActionError(err);
    } finally {
      setAdding(false);
    }
  }

  const isNotFound = error?.status === 404;

  return (
    <section className="product-detail-page">
      <div className="back-nav">
        <Link to="/shop" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to shop</span>
        </Link>
      </div>

      {loading ? (
        <ProductDetailSkeleton />
      ) : isNotFound ? (
        <EmptyState
          icon={PackageSearch}
          title="404 — Product not found"
          description="This product does not exist or may have been removed from the catalogue."
          action={
            <Link to="/shop" className="ui-btn ui-btn--primary ui-btn--md">
              Browse all products
            </Link>
          }
        />
      ) : error ? (
        <>
          <Banner
            variant={error?.isServiceUnavailable ? "warning" : "error"}
            title={error?.isServiceUnavailable ? "Catalogue unavailable" : "Could not load product"}
            message={error?.message}
            onRetry={loadProduct}
          />
          <EmptyState
            icon={PackageSearch}
            title="Product temporarily unavailable"
            description="Please retry once the Products service recovers."
          />
        </>
      ) : product ? (
        <Card className="product-detail-layout">
          <ProductImage
            src={product.image_url}
            name={product.name}
            size="detail"
            lazy={false}
          />

          <div className="product-detail-info">
            {(() => {
              const stockState = getStockState(product.stock);
              return (
                <>
                  <div className="product-detail-header">
                    <div>
                      {product.category && (
                        <div className="product-detail-category">
                          <Badge tone="primary">{product.category}</Badge>
                        </div>
                      )}
                      <h1>{product.name}</h1>
                    </div>
                    {stockState.showBadge && (
                      <Badge tone={stockState.tone}>{stockState.label}</Badge>
                    )}
                  </div>

                  <PriceTag amount={product.price} size="xl" />

                  <p className="product-detail-desc">
                    {product.description || "No description provided."}
                  </p>

                  <Banner
                    variant={actionError?.isServiceUnavailable ? "warning" : "error"}
                    title={actionError?.isServiceUnavailable ? "Service unavailable" : "Could not add item"}
                    message={actionError?.message}
                  />

                  <div className="product-detail-purchase">
                    {!stockState.outOfStock && (
                      <div className="detail-qty-group">
                        <span className="muted small-text">Quantity</span>
                        <QuantityStepper
                          value={qty}
                          min={1}
                          max={product.stock}
                          disabled={adding}
                          onChange={setQty}
                          itemName={product.name}
                        />
                      </div>
                    )}

                    <Button
                      variant="primary"
                      size="lg"
                      loading={adding}
                      disabled={stockState.outOfStock || adding}
                      onClick={handleAddToCart}
                    >
                      {adding ? (
                        "Adding..."
                      ) : stockState.outOfStock ? (
                        "Out of stock"
                      ) : (
                        <span className="btn-inline-content">
                          <ShoppingCart size={18} aria-hidden="true" />
                          <span>Add to cart</span>
                        </span>
                      )}
                    </Button>
                  </div>
                </>
              );
            })()}
          </div>
        </Card>
      ) : null}
    </section>
  );
}
