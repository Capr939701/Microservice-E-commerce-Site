import { describe, expect, it } from "vitest";
import { filterAndSortProducts, filterProducts, sortProducts } from "./catalog";
import { getCartBadgeCount } from "./cartCount";
import { formatPrice, getProductPlaceholder, getStockState } from "./format";

describe("formatPrice", () => {
  it("formats whole INR amounts without decimals using en-IN grouping", () => {
    expect(formatPrice(799)).toBe("₹799");
    expect(formatPrice(1299.0)).toBe("₹1,299");
    expect(formatPrice(125000)).toBe("₹1,25,000");
    expect(formatPrice(0)).toBe("₹0");
  });

  it("formats fractional INR amounts with 2 decimals", () => {
    expect(formatPrice(799.5)).toBe("₹799.50");
    expect(formatPrice(1299.25)).toBe("₹1,299.25");
  });
});

describe("getStockState", () => {
  it("returns Out of stock when stock is 0 or less", () => {
    expect(getStockState(0)).toMatchObject({
      status: "out",
      label: "Out of stock",
      tone: "danger",
      outOfStock: true,
      showBadge: true,
    });
  });

  it("returns amber 'Only N left' when stock is 1 to 9", () => {
    expect(getStockState(1)).toMatchObject({
      status: "low",
      label: "Only 1 left",
      tone: "warning",
      outOfStock: false,
      showBadge: true,
    });
    expect(getStockState(9)).toMatchObject({
      status: "low",
      label: "Only 9 left",
      tone: "warning",
      outOfStock: false,
      showBadge: true,
    });
  });

  it("hides stock badge when stock is 10 or more", () => {
    expect(getStockState(10)).toMatchObject({
      status: "in",
      label: null,
      outOfStock: false,
      showBadge: false,
    });
    expect(getStockState(50).showBadge).toBe(false);
  });
});

describe("filterProducts and sortProducts", () => {
  const sample = [
    { id: 1, name: "Wireless Mouse", category: "Computer Accessories", price: 799 },
    { id: 2, name: "Mechanical Keyboard", category: "Computer Accessories", price: 3499 },
    { id: 3, name: "Wireless Headphones", category: "Audio", price: 1299 },
  ];

  it("filters products case-insensitively by name and category", () => {
    expect(filterProducts(sample, "mouse").map((p) => p.id)).toEqual([1]);
    expect(filterProducts(sample, "  HEADPHONES ").map((p) => p.id)).toEqual([3]);
    expect(filterProducts(sample, "", "Audio").map((p) => p.id)).toEqual([3]);
    expect(filterProducts(sample, "wireless", "Computer Accessories").map((p) => p.id)).toEqual([1]);
    expect(filterProducts(sample, "").length).toBe(3);
  });

  it("sorts by featured, price asc/desc, and name A-Z without mutating input", () => {
    expect(sortProducts(sample, "featured").map((p) => p.id)).toEqual([1, 2, 3]);
    expect(sortProducts(sample, "price-asc").map((p) => p.id)).toEqual([1, 3, 2]);
    expect(sortProducts(sample, "price-desc").map((p) => p.id)).toEqual([2, 3, 1]);
    expect(sortProducts(sample, "name-asc").map((p) => p.id)).toEqual([2, 3, 1]);
    expect(sample.map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it("combines filter, category, and sort", () => {
    const res = filterAndSortProducts(sample, "wireless", "price-desc", "All");
    expect(res.map((p) => p.name)).toEqual(["Wireless Headphones", "Wireless Mouse"]);
  });
});

describe("getCartBadgeCount", () => {
  it("reads item_count or sums items[].qty cleanly", () => {
    expect(getCartBadgeCount(null)).toBe(0);
    expect(getCartBadgeCount({ items: [], item_count: 0 })).toBe(0);
    expect(getCartBadgeCount({ item_count: 5, items: [{ qty: 2 }, { qty: 3 }] })).toBe(5);
    expect(getCartBadgeCount({ items: [{ qty: 2 }, { qty: 4 }] })).toBe(6);
  });
});

describe("getProductPlaceholder", () => {
  it("generates deterministic gradient and uppercase initial from product name", () => {
    const a = getProductPlaceholder("wireless Mouse");
    const b = getProductPlaceholder("wireless Mouse");
    expect(a.initial).toBe("W");
    expect(a.background).toBe(b.background);
  });
});
