export const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8080"
).replace(/\/+$/, "");

// Note: storing JWTs in localStorage for demo simplicity; httpOnly cookies are the safer production choice.
export const TOKEN_STORAGE_KEY = "ecommerce_jwt";

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode failures gracefully
  }
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const json = atob(padded);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isTokenExpired(claims) {
  if (!claims || typeof claims.exp !== "number") return false;
  return Date.now() / 1000 >= claims.exp;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isServiceUnavailable = status === 503 || status === 502 || status === 504;
  }
}

function extractErrorMessage(payload, status, statusText) {
  if (status === 403) {
    return "You don't have permission";
  }
  if (payload && typeof payload === "object") {
    if (typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
    if (Array.isArray(payload.detail) && payload.detail.length > 0) {
      return payload.detail
        .map((err) => err?.msg || "Invalid input")
        .join("; ");
    }
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
  }
  if (status >= 500) {
    return "Service is temporarily unavailable. Please try again shortly.";
  }
  return statusText || `Request failed (${status})`;
}

export async function apiRequest(path, options = {}) {
  const {
    method = "GET",
    body,
    headers = {},
    skipAuthRedirect = false,
  } = options;

  const token = getStoredToken();
  const requestHeaders = { ...headers };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined && !requestHeaders["Content-Type"]) {
    requestHeaders["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      503,
      "Unable to reach the API gateway. Please check that the services are running."
    );
  }

  let payload = null;
  const contentType = response.headers?.get?.("content-type") || "";
  if (response.status !== 204 && contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuthRedirect) {
      setStoredToken(null);
      if (typeof onUnauthorizedCallback === "function") {
        onUnauthorizedCallback();
      }
    }
    const message = extractErrorMessage(payload, response.status, response.statusText);
    throw new ApiError(response.status, message);
  }

  return payload;
}

export async function checkHealth(path) {
  try {
    const response = await fetch(`${API_URL}${path}`);
    if (!response.ok) return "down";
    const contentType = response.headers?.get?.("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      const deps = Object.values(data?.dependencies || {});
      if (deps.some((state) => state === "open")) {
        return "degraded";
      }
    }
    return "up";
  } catch {
    return "down";
  }
}

export const api = {
  register: (email, password) =>
    apiRequest("/auth/register", {
      method: "POST",
      body: { email, password },
      skipAuthRedirect: true,
    }),
  login: (email, password) =>
    apiRequest("/auth/login", {
      method: "POST",
      body: { email, password },
      skipAuthRedirect: true,
    }),
  getProducts: (category) =>
    apiRequest(
      category ? `/products?category=${encodeURIComponent(category)}` : "/products"
    ),
  getProductCategories: () => apiRequest("/products/categories"),
  getProduct: (productId) => apiRequest(`/products/${productId}`),
  getCart: () => apiRequest("/cart"),
  addToCart: (productId, qty = 1) =>
    apiRequest("/cart/items", {
      method: "POST",
      body: { product_id: productId, qty },
    }),
  updateCartItem: (productId, qty) =>
    apiRequest(`/cart/items/${productId}`, {
      method: "PUT",
      body: { qty },
    }),
  removeCartItem: (productId) =>
    apiRequest(`/cart/items/${productId}`, { method: "DELETE" }),
  clearCart: () => apiRequest("/cart", { method: "DELETE" }),
  createOrder: () => apiRequest("/orders", { method: "POST" }),
  getOrders: () => apiRequest("/orders"),
  getOrder: (orderId) => apiRequest(`/orders/${orderId}`),
  createPayment: (orderId) =>
    apiRequest("/payments/create", {
      method: "POST",
      body: { order_id: orderId },
    }),
  simulateMockPayment: (paymentId, outcome) =>
    apiRequest("/payments/mock/simulate", {
      method: "POST",
      body: { payment_id: paymentId, outcome },
    }),
  verifyPayment: (payload) =>
    apiRequest("/payments/verify", {
      method: "POST",
      body: payload,
    }),
  createProduct: (product) =>
    apiRequest("/products", {
      method: "POST",
      body: product,
    }),
  updateProduct: (productId, product) =>
    apiRequest(`/products/${productId}`, {
      method: "PUT",
      body: product,
    }),
  deleteProduct: (productId) =>
    apiRequest(`/products/${productId}`, { method: "DELETE" }),
  getAdminOrders: () => apiRequest("/admin/orders"),
  getControlServices: () => apiRequest("/control/services"),
  controlService: (name, action) =>
    apiRequest(`/control/services/${name}/${action}`, { method: "POST" }),
  getControlLog: () => apiRequest("/control/log"),
};
