import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  User,
  X,
} from "lucide-react";
import { STORE_NAME } from "../config";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useShopSearch } from "../context/SearchContext";

export function Navbar() {
  const { isAuthenticated, user, role, logout } = useAuth();
  const { itemCount } = useCart();
  const { searchQuery, setSearchQuery } = useShopSearch();
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);

  // Role-based navigation is UX only; backend services enforce roles.
  const isAdmin = isAuthenticated && role === "admin";

  useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setMenuOpen(false);
      }
    }
    function handleClickOutside(e) {
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  function handleLogout() {
    setAccountOpen(false);
    setMenuOpen(false);
    logout();
    navigate("/login");
  }

  function handleSearchChange(e) {
    setSearchQuery(e.target.value);
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    if (location.pathname !== "/shop") {
      navigate("/shop");
    }
    setMenuOpen(false);
  }

  const displayEmail = user?.email || (user?.id ? `User #${user.id}` : "Account");

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <div className="navbar-left">
          <Link to={isAdmin ? "/admin" : "/shop"} className="brand">
            <span className="brand-mark" aria-hidden="true">
              <ShoppingBag size={18} />
            </span>
            <span>{STORE_NAME}</span>
          </Link>

          {isAdmin && (
            <nav className="admin-nav desktop-only" aria-label="Admin navigation">
              <NavLink to="/admin" end className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Dashboard
              </NavLink>
              <NavLink to="/admin/products" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Products
              </NavLink>
              <NavLink to="/admin/orders" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Orders
              </NavLink>
              <NavLink to="/admin/control" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Control
              </NavLink>
            </nav>
          )}
        </div>

        {!isAdmin && (
          <form className="header-search desktop-only" role="search" onSubmit={handleSearchSubmit}>
            <label htmlFor="header-search-input" className="sr-only">
              Search products
            </label>
            <Search size={16} className="header-search-icon" aria-hidden="true" />
            <input
              id="header-search-input"
              type="search"
              className="header-search-input"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search products..."
            />
            {searchQuery && (
              <button
                type="button"
                className="header-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </form>
        )}

        <div className="navbar-right desktop-only">
          {!isAdmin && (
            <NavLink
              to="/cart"
              className={({ isActive }) =>
                `cart-nav-btn ${isActive ? "active" : ""}`.trim()
              }
              aria-label={`Cart (${itemCount} ${itemCount === 1 ? "item" : "items"})`}
            >
              <ShoppingCart size={18} aria-hidden="true" />
              <span className="cart-nav-label">Cart</span>
              {itemCount > 0 && (
                <span className="cart-badge" data-testid="cart-badge">
                  {itemCount}
                </span>
              )}
            </NavLink>
          )}

          {isAuthenticated ? (
            <div className="account-menu-wrap" ref={accountRef}>
              <button
                type="button"
                className="account-trigger"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => setAccountOpen((open) => !open)}
              >
                <User size={16} aria-hidden="true" />
                <span className="account-email">{displayEmail}</span>
                {isAdmin && <span className="account-role-tag">Admin</span>}
                <ChevronDown size={15} aria-hidden="true" />
              </button>

              {accountOpen && (
                <div className="account-dropdown" role="menu">
                  <div className="account-dropdown-header">
                    <span className="muted small-text">Signed in as</span>
                    <strong>{displayEmail}</strong>
                  </div>
                  {!isAdmin && (
                    <Link to="/orders" role="menuitem" className="dropdown-item">
                      <Package size={15} aria-hidden="true" />
                      <span>Orders</span>
                    </Link>
                  )}
                  {isAdmin && (
                    <Link to="/shop" role="menuitem" className="dropdown-item">
                      <ShoppingBag size={15} aria-hidden="true" />
                      <span>View Storefront</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item dropdown-item--danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="nav-auth">
              <NavLink to="/login" className="ui-btn ui-btn--ghost ui-btn--sm">
                Login
              </NavLink>
              <NavLink to="/register" className="ui-btn ui-btn--primary ui-btn--sm">
                Register
              </NavLink>
            </div>
          )}
        </div>

        <div className="mobile-controls">
          {!isAdmin && (
            <Link
              to="/cart"
              className="cart-nav-btn"
              aria-label={`Cart (${itemCount} ${itemCount === 1 ? "item" : "items"})`}
            >
              <ShoppingCart size={18} aria-hidden="true" />
              {itemCount > 0 && (
                <span className="cart-badge" data-testid="cart-badge-mobile">
                  {itemCount}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            className="ui-icon-btn hamburger-btn"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-nav-drawer" className="mobile-drawer">
          <div className="container mobile-drawer-inner">
            {!isAdmin && (
              <form className="header-search header-search--mobile" role="search" onSubmit={handleSearchSubmit}>
                <label htmlFor="mobile-search-input" className="sr-only">
                  Search products
                </label>
                <Search size={16} className="header-search-icon" aria-hidden="true" />
                <input
                  id="mobile-search-input"
                  type="search"
                  className="header-search-input"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="Search products..."
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="header-search-clear"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </form>
            )}

            <nav className="mobile-nav-links" aria-label="Mobile navigation">
              {isAdmin ? (
                <>
                  <NavLink to="/admin" end className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Dashboard
                  </NavLink>
                  <NavLink to="/admin/products" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Products
                  </NavLink>
                  <NavLink to="/admin/orders" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Orders
                  </NavLink>
                  <NavLink to="/admin/control" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Control
                  </NavLink>
                </>
              ) : (
                <>
                  <NavLink to="/shop" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Shop
                  </NavLink>
                  <NavLink to="/cart" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                    Cart {itemCount > 0 ? `(${itemCount})` : ""}
                  </NavLink>
                  {isAuthenticated && (
                    <NavLink to="/orders" className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}>
                      Orders
                    </NavLink>
                  )}
                </>
              )}
            </nav>

            <div className="mobile-drawer-auth">
              {isAuthenticated ? (
                <div className="mobile-user-row">
                  <span className="muted small-text">{displayEmail}</span>
                  <button
                    type="button"
                    className="ui-btn ui-btn--secondary ui-btn--sm"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              ) : (
                <div className="mobile-auth-actions">
                  <NavLink to="/login" className="ui-btn ui-btn--secondary ui-btn--md ui-btn--full">
                    Login
                  </NavLink>
                  <NavLink to="/register" className="ui-btn ui-btn--primary ui-btn--md ui-btn--full">
                    Register
                  </NavLink>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
