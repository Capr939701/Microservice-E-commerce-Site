import { Link } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import { STORE_NAME } from "../config";
import { ServiceStatusDots } from "./ServiceStatusDots";

export function SystemStatusFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <Link to="/shop" className="brand footer-logo">
            <ShoppingBag size={20} aria-hidden="true" />
            <span>{STORE_NAME}</span>
          </Link>
          <p className="muted footer-tagline">
            Everyday tech essentials with transparent pricing and instant checkout.
          </p>
        </div>

        <div className="footer-columns">
          <div className="footer-col">
            <h3>Shop</h3>
            <ul>
              <li><Link to="/shop">All products</Link></li>
              <li><Link to="/cart">Shopping cart</Link></li>
              <li><a href="#featured">Featured items</a></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Customer care</h3>
            <ul>
              <li><a href="#shipping">Shipping &amp; delivery</a></li>
              <li><a href="#returns">Easy returns</a></li>
              <li><a href="#payments">Test payments</a></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Company</h3>
            <ul>
              <li><a href="#about">About {STORE_NAME}</a></li>
              <li><a href="#privacy">Privacy policy</a></li>
              <li><a href="#terms">Terms of use</a></li>
            </ul>
          </div>
        </div>
      </div>

      <div className="status-bar">
        <div className="container status-strip">
          <span className="status-label">System status</span>
          <ServiceStatusDots />
        </div>
      </div>
    </footer>
  );
}
