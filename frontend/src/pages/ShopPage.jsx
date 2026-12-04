import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { useAuth } from "../context/AuthContext";

function formatPrice(amount) {
  return `₹${Number(amount).toFixed(2)}`;
}

export function ShopPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState("");
  const [addingId, setAddingId] = useState(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getProducts();
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  async function handleAddToCart(product) {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: "/shop" } });
      return;
    }
    setActionError(null);
    setNotice("");
    setAddingId(product.id);
    try {
      await api.addToCart(product.id, 1);
      setNotice(`Added "${product.name}" to your cart.`);
    } catch (err) {
      setActionError(err);
    } finally {
      setAddingId(null);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Shop</h1>
          <p className="muted">Browse products and add items to your cart.</p>
        </div>
      </div>

      <Banner
        variant={error?.isServiceUnavailable ? "warning" : "error"}
        title={error?.isServiceUnavailable ? "Catalogue unavailable" : "Could not load products"}
        message={error?.message}
        onRetry={loadProducts}
      />

      <Banner
        variant={actionError?.isServiceUnavailable ? "warning" : "error"}
        title={actionError?.isServiceUnavailable ? "Service unavailable" : "Could not add item"}
        message={actionError?.message}
      />

      <Banner variant="success" message={notice} />

      {loading ? (
        <div className="state-box">Loading products...</div>
      ) : error ? (
        <div className="empty-card">
          <h3>Products could not be loaded</h3>
          <p className="muted">
            Your existing cart and orders remain available while the catalogue recovers.
          </p>
        </div>
      ) : products.length === 0 ? (
        <div className="empty-card">
          <h3>No products available</h3>
          <p className="muted">Check back later when new items are added to the catalogue.</p>
        </div>
      ) : (
        <div className="product-grid">
          {products.map((product) => {
            const outOfStock = product.stock <= 0;
            return (
              <article key={product.id} className="card product-card">
                <div className="product-top">
                  <h3>{product.name}</h3>
                  <span className={`stock-badge ${outOfStock ? "out" : "in"}`}>
                    {outOfStock ? "Out of stock" : `${product.stock} in stock`}
                  </span>
                </div>
                <p className="muted product-desc">
                  {product.description || "No description provided."}
                </p>
                <div className="product-bottom">
                  <span className="price">{formatPrice(product.price)}</span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={outOfStock || addingId === product.id}
                    onClick={() => handleAddToCart(product)}
                  >
                    {addingId === product.id
                      ? "Adding..."
                      : outOfStock
                        ? "Out of stock"
                        : "Add to cart"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
