import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TOKEN_STORAGE_KEY } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { ProtectedRoute } from "./ProtectedRoute";

function makeJwt(claims) {
  const payload = btoa(JSON.stringify(claims))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `hdr.${payload}.sig`;
}

function renderWithRoutes(initialPath) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route path="/shop" element={<div>Shop Screen</div>} />
          <Route
            path="/cart"
            element={
              <ProtectedRoute>
                <div>Private Cart</div>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRole="admin">
                <div>Admin Area</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

describe("ProtectedRoute", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("redirects unauthenticated users to /login", () => {
    renderWithRoutes("/cart");
    expect(screen.getByText("Login Screen")).toBeInTheDocument();
  });

  it("blocks user tokens with a 403 page on /admin and allows admin tokens", () => {
    localStorage.setItem(
      TOKEN_STORAGE_KEY,
      makeJwt({ sub: "1", email: "user@shop.com", role: "user" })
    );

    const { unmount } = renderWithRoutes("/cart");
    expect(screen.getByText("Private Cart")).toBeInTheDocument();
    unmount();

    const userAdminView = renderWithRoutes("/admin");
    expect(screen.getByText("403 — Access denied")).toBeInTheDocument();
    expect(screen.getByText("You don't have permission to view this page.")).toBeInTheDocument();
    userAdminView.unmount();

    localStorage.setItem(
      TOKEN_STORAGE_KEY,
      makeJwt({ sub: "99", email: "admin@shop.com", role: "admin" })
    );
    renderWithRoutes("/admin");
    expect(screen.getByText("Admin Area")).toBeInTheDocument();
  });
});
