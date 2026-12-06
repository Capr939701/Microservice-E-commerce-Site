import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../App";
import { ApiError, TOKEN_STORAGE_KEY, api } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import { SearchProvider } from "../context/SearchContext";
import { ToastProvider } from "../context/ToastContext";

function makeJwt(claims) {
  const payload = btoa(JSON.stringify(claims))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `hdr.${payload}.sig`;
}

const SAMPLE_PRODUCTS = [
  { id: 1, name: "Wireless Mouse", category: "Computer Accessories", description: "Ergonomic mouse", price: 799, stock: 50, image_url: "" },
  { id: 2, name: "Mechanical Keyboard", category: "Computer Accessories", description: "Blue switches", price: 3499, stock: 5, image_url: "" },
  { id: 3, name: "USB-C Hub", category: "Storage & Networking", description: "7-in-1 hub", price: 1999, stock: 0, image_url: "" },
];

function renderApp(initialPath = "/shop") {
  return render(
    <AuthProvider>
      <CartProvider>
        <SearchProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={[initialPath]}>
              <AppRoutes />
            </MemoryRouter>
          </ToastProvider>
        </SearchProvider>
      </CartProvider>
    </AuthProvider>
  );
}

describe("Redesigned storefront, header cart badge, detail and 404", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ status: "ok", dependencies: {} }),
      })
    );
  });

  it("hides Orders link when logged out, filters by category/search, and sorts products", async () => {
    vi.spyOn(api, "getProducts").mockResolvedValue(SAMPLE_PRODUCTS);
    vi.spyOn(api, "getProductCategories").mockResolvedValue([
      "Computer Accessories",
      "Storage & Networking",
    ]);

    renderApp("/shop");
    await screen.findByText("Wireless Mouse");

    expect(screen.queryByRole("link", { name: /^Orders$/i })).not.toBeInTheDocument();
    expect(screen.getByText("Only 5 left")).toBeInTheDocument();
    expect(screen.getAllByText("Out of stock").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Storage & Networking" }));
    expect(screen.getByText("USB-C Hub")).toBeInTheDocument();
    expect(screen.queryByText("Wireless Mouse")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All" }));

    const searchInput = screen.getByLabelText("Search products");
    fireEvent.change(searchInput, { target: { value: "keyboard" } });

    expect(screen.getByText("Mechanical Keyboard")).toBeInTheDocument();
    expect(screen.queryByText("Wireless Mouse")).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price-desc" } });

    const titles = screen
      .getAllByRole("heading", { level: 3 })
      .map((el) => el.textContent);
    expect(titles.slice(0, 3)).toEqual(["Mechanical Keyboard", "USB-C Hub", "Wireless Mouse"]);
  });

  it("updates header cart badge immediately and shows toast on Add to cart", async () => {
    localStorage.setItem(
      TOKEN_STORAGE_KEY,
      makeJwt({ sub: "1", email: "shopper@example.com", role: "user" })
    );
    vi.spyOn(api, "getCart").mockResolvedValue({ items: [], item_count: 0, total: 0 });
    vi.spyOn(api, "getProducts").mockResolvedValue(SAMPLE_PRODUCTS);
    vi.spyOn(api, "addToCart").mockResolvedValue({
      items: [{ product_id: 1, name: "Wireless Mouse", unit_price: 799, qty: 1, line_total: 799 }],
      item_count: 1,
      total: 799,
    });

    renderApp("/shop");
    await screen.findByText("Wireless Mouse");

    expect(screen.queryByTestId("cart-badge")).not.toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", { name: /Add to cart/i });
    fireEvent.click(addButtons[0]);

    await waitFor(() => {
      expect(screen.getByTestId("cart-badge")).toHaveTextContent("1");
      expect(screen.getByText("Added to cart")).toBeInTheDocument();
    });

    // Account menu shows email, Orders, and Logout, and closes on Escape
    const trigger = screen.getByRole("button", { name: /shopper@example\.com/i });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: /Orders/i })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Logout/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("renders product detail capped at stock and shows 404 for unknown product or route", async () => {
    vi.spyOn(api, "getProduct")
      .mockResolvedValueOnce({
        id: 2,
        name: "Mechanical Keyboard",
        category: "Computer Accessories",
        description: "Blue switches",
        price: 3499,
        stock: 2,
        image_url: "",
      })
      .mockRejectedValueOnce(new ApiError(404, "Product not found"));

    const first = renderApp("/product/2");
    await screen.findByRole("heading", { name: "Mechanical Keyboard" });
    expect(screen.getByText("Computer Accessories")).toBeInTheDocument();
    const incBtn = screen.getByRole("button", { name: "Increase quantity of Mechanical Keyboard" });
    fireEvent.click(incBtn);
    expect(incBtn).toBeDisabled();
    first.unmount();

    const missingProd = renderApp("/product/999");
    await screen.findByText("404 — Product not found");
    missingProd.unmount();

    renderApp("/some/unknown/page");
    await screen.findByText("404 — Page not found");
  });
});
