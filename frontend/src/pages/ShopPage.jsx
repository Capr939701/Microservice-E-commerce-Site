import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, PackageX, RotateCcw, SearchX, ShieldCheck, Truck, X } from "lucide-react";
import { api } from "../api/client";
import { Banner } from "../components/Banner";
import { ProductCard } from "../components/ProductCard";
import { Button, EmptyState, ProductGridSkeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useShopSearch } from "../context/SearchContext";
import { useToast } from "../context/ToastContext";
import { filterAndSortProducts, SORT_OPTIONS } from "../utils/catalog";

export function ShopPage() {
  const { isAuthenticated } = useAuth();
  const { addItemToCart } = useCart();
  const { searchQuery, setSearchQuery } = useShopSearch();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("featured");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [addingId, setAddingId] = useState(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [prodRes, catRes] = await Promise.allSettled([
      api.getProducts(),
      api.getProductCategories(),
    ]);

    if (prodRes.status === "fulfilled") {
      const list = Array.isArray(prodRes.value) ? prodRes.value : [];
      setProducts(list);

      if (catRes.status === "fulfilled" && Array.isArray(catRes.value) && catRes.value.length > 0) {
        setCategories(catRes.value);
      } else {
        const derived = Array.from(
          new Set(list.map((p) => p?.category).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b));
        setCategories(derived);
      }
    } else {
      setError(prodRes.reason);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const visibleProducts = useMemo(
    () => filterAndSortProducts(products, searchQuery, sortBy, selectedCategory),
    [products, searchQuery, sortBy, selectedCategory]
  );

  async function handleAddToCart(product) {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: "/shop" } });
      return;
    }
    setActionError(null);
    setAddingId(product.id);
    try {
      await addItemToCart(product.id, 1);
      showToast("Added to cart", { tone: "success" });
    } catch (err) {
      setActionError(err);
    } finally {
      setAddingId(null);
    }
  }

  function handleScrollToCatalog() {
    const el = document.getElementById("catalog");
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }

  const chipOptions = ["All", ...categories];
  const hasFilters = Boolean(searchQuery.trim()) || selectedCategory !== "All";

  return (
    <div className="shop-page">
      <section className="hero-banner" aria-labelledby="hero-heading">
        <div className="hero-content">
          <h1 id="hero-heading">Clean gear for everyday work</h1>
          <p className="hero-subline">
            Thoughtfully selected accessories and peripherals with transparent pricing and live inventory.
          </p>
          <div className="hero-actions">
            <Button variant="primary" size="lg" onClick={handleScrollToCatalog}>
              <span className="btn-inline-content">
                <span>Shop now</span>
                <ArrowRight size={17} aria-hidden="true" />
              </span>
            </Button>
          </div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Store guarantees">
        <div className="trust-item">
          <Truck size={18} className="trust-icon" aria-hidden="true" />
          <span>Free delivery over ₹999</span>
        </div>
        <div className="trust-item">
          <ShieldCheck size={18} className="trust-icon" aria-hidden="true" />
          <span>Secure test payments</span>
        </div>
        <div className="trust-item">
          <RotateCcw size={18} className="trust-icon" aria-hidden="true" />
          <span>Easy returns</span>
        </div>
      </section>

      <section id="catalog" aria-labelledby="catalog-heading">
        {!loading && !error && categories.length > 0 && (
          <div className="category-chips" role="group" aria-label="Filter by category">
            {chipOptions.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`category-chip ${active ? "active" : ""}`.trim()}
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        <div className="catalog-toolbar">
          <div className="catalog-heading-group">
            <h2 id="catalog-heading">Products</h2>
            {!loading && !error && (
              <span className="muted result-count">
                {visibleProducts.length} {visibleProducts.length === 1 ? "product" : "products"}
              </span>
            )}
            {searchQuery.trim() && (
              <button
                type="button"
                className="search-chip"
                onClick={() => setSearchQuery("")}
                aria-label={`Clear search "${searchQuery.trim()}"`}
              >
                <span>Search: &ldquo;{searchQuery.trim()}&rdquo;</span>
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <label className="filter-control" htmlFor="catalog-sort">
            <span className="muted small-text">Sort by</span>
            <select
              id="catalog-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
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

        {loading ? (
          <ProductGridSkeleton count={4} />
        ) : error ? (
          <EmptyState
            icon={PackageX}
            title="Products could not be loaded"
            description="Your existing cart and orders remain available while the catalogue recovers."
            action={
              <Button variant="secondary" onClick={loadProducts}>
                Retry
              </Button>
            }
          />
        ) : products.length === 0 ? (
          <EmptyState
            icon={PackageX}
            title="No products available"
            description="Check back later when new items are added to the catalogue."
          />
        ) : visibleProducts.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No matching products"
            description={
              searchQuery.trim()
                ? `No products matched "${searchQuery.trim()}"${selectedCategory !== "All" ? ` in ${selectedCategory}` : ""}.`
                : `No products found in ${selectedCategory}.`
            }
            action={
              hasFilters && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("All");
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <div className="product-grid">
            {visibleProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                adding={addingId === product.id}
                onAddToCart={handleAddToCart}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
