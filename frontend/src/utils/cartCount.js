/**
 * Compute total item count for the header cart badge from a CartOut payload.
 */
export function getCartBadgeCount(cart) {
  if (!cart || typeof cart !== "object") return 0;
  if (typeof cart.item_count === "number" && Number.isFinite(cart.item_count)) {
    return Math.max(0, Math.trunc(cart.item_count));
  }
  if (!Array.isArray(cart.items)) return 0;
  return cart.items.reduce((sum, item) => {
    const qty = Number(item?.qty);
    return sum + (Number.isFinite(qty) && qty > 0 ? Math.trunc(qty) : 0);
  }, 0);
}
