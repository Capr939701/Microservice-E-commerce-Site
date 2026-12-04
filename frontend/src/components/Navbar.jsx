import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { isAuthenticated, user, role, logout } = useAuth();
  const navigate = useNavigate();

  // Role-based navigation is UX only; backend services enforce roles.
  const isAdmin = isAuthenticated && role === "admin";

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to={isAdmin ? "/admin" : "/shop"} className="brand">
          MicroShop
        </Link>
        <nav className="nav-links" aria-label="Main navigation">
          {isAdmin ? (
            <>
              <NavLink to="/admin" end className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Dashboard
              </NavLink>
              <NavLink to="/admin/products" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Products
              </NavLink>
              <NavLink to="/admin/orders" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Orders
              </NavLink>
            </>
          ) : (
            <>
              <NavLink to="/shop" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Shop
              </NavLink>
              <NavLink to="/cart" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Cart
              </NavLink>
              <NavLink to="/orders" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                Orders
              </NavLink>
            </>
          )}
        </nav>
        <div className="nav-auth">
          {isAuthenticated ? (
            <>
              <span className="user-chip">
                {user?.email || `User #${user?.id}`}
                {isAdmin && " (admin)"}
              </span>
              <button type="button" className="btn btn-sm btn-outline" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="btn btn-sm btn-outline">
                Login
              </NavLink>
              <NavLink to="/register" className="btn btn-sm btn-primary">
                Register
              </NavLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
