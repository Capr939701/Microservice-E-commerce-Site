import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { getCartBadgeCount } from "../utils/cartCount";
import { useAuth } from "./AuthContext";

const CartContext = createContext(null);

const FALLBACK_CART_CONTEXT = {
  cart: null,
  itemCount: 0,
  setCartData: () => {},
  refreshCart: async () => null,
  addItemToCart: (productId, qty = 1) => api.addToCart(productId, qty),
  updateItemQty: (productId, qty) => api.updateCartItem(productId, qty),
  removeItem: (productId) => api.removeCartItem(productId),
  clearLocalCart: () => {},
};

export function CartProvider({ children }) {
  const { isAuthenticated, role } = useAuth();
  const [cart, setCart] = useState(null);

  const shouldLoadCart = isAuthenticated && role !== "admin";

  const refreshCart = useCallback(async () => {
    if (!shouldLoadCart) {
      setCart(null);
      return null;
    }
    try {
      const data = await api.getCart();
      setCart(data);
      return data;
    } catch {
      return null;
    }
  }, [shouldLoadCart]);

  useEffect(() => {
    if (!shouldLoadCart) {
      setCart(null);
      return;
    }
    let active = true;
    api
      .getCart()
      .then((data) => {
        if (active) setCart(data);
      })
      .catch(() => {
        // Ignore initial badge fetch failures (e.g. Cart service down)
      });
    return () => {
      active = false;
    };
  }, [shouldLoadCart]);

  const addItemToCart = useCallback(async (productId, qty = 1) => {
    const updated = await api.addToCart(productId, qty);
    setCart(updated);
    return updated;
  }, []);

  const updateItemQty = useCallback(async (productId, qty) => {
    const updated = await api.updateCartItem(productId, qty);
    setCart(updated);
    return updated;
  }, []);

  const removeItem = useCallback(async (productId) => {
    const updated = await api.removeCartItem(productId);
    setCart(updated);
    return updated;
  }, []);

  const clearLocalCart = useCallback(() => {
    setCart({ items: [], item_count: 0, total: 0 });
  }, []);

  const itemCount = useMemo(
    () => (shouldLoadCart ? getCartBadgeCount(cart) : 0),
    [shouldLoadCart, cart]
  );

  const value = useMemo(
    () => ({
      cart,
      itemCount,
      setCartData: setCart,
      refreshCart,
      addItemToCart,
      updateItemQty,
      removeItem,
      clearLocalCart,
    }),
    [cart, itemCount, refreshCart, addItemToCart, updateItemQty, removeItem, clearLocalCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext) || FALLBACK_CART_CONTEXT;
}
