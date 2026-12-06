import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiRequest,
  checkHealth,
  decodeJwtPayload,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from "./client";

function makeJsonResponse(status, body, statusText = "Error") {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: {
      get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null),
    },
    json: async () => body,
  };
}

describe("API client", () => {
  beforeEach(() => {
    localStorage.clear();
    setUnauthorizedHandler(null);
    vi.restoreAllMocks();
  });

  it("attaches Authorization header when a token is stored", async () => {
    setStoredToken("abc.def.ghi");
    const fetchMock = vi.fn().mockResolvedValue(makeJsonResponse(200, { ok: true }, "OK"));
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiRequest("/cart");
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/cart",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer abc.def.ghi" }),
      })
    );
  });

  it("maps 503 responses using server detail text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeJsonResponse(503, { detail: "Product catalogue is temporarily unavailable" })
      )
    );

    await expect(apiRequest("/products")).rejects.toMatchObject({
      name: "ApiError",
      status: 503,
      isServiceUnavailable: true,
      message: "Product catalogue is temporarily unavailable",
    });
  });

  it("formats FastAPI 422 validation errors and network failures cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeJsonResponse(422, { detail: [{ msg: "String should have at least 8 characters" }] })
      )
    );
    await expect(apiRequest("/auth/register", { method: "POST", body: {} })).rejects.toThrow(
      "String should have at least 8 characters"
    );

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiRequest("/products")).rejects.toBeInstanceOf(ApiError);
  });

  it("auto-logs out on 401 and decodes JWT role claim", async () => {
    const payload = btoa(JSON.stringify({ sub: "42", email: "a@b.com", role: "admin" }));
    const fakeJwt = `hdr.${payload}.sig`;
    expect(decodeJwtPayload(fakeJwt)).toMatchObject({ sub: "42", role: "admin" });

    setStoredToken(fakeJwt);
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeJsonResponse(401, { detail: "Invalid or expired token" }))
    );

    await expect(apiRequest("/orders")).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(getStoredToken()).toBeNull();
  });

  it("maps 403 responses to a permission error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeJsonResponse(403, { detail: "Admin access required" }))
    );

    await expect(apiRequest("/admin/orders")).rejects.toMatchObject({
      status: 403,
      message: "You don't have permission",
    });
  });

  it("reports up, degraded (open dependency breaker), and down from checkHealth", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(makeJsonResponse(200, { status: "ok", dependencies: { products: "closed" } }, "OK"))
        .mockResolvedValueOnce(makeJsonResponse(200, { status: "ok", dependencies: { products: "open" } }, "OK"))
        .mockResolvedValueOnce(makeJsonResponse(503, { detail: "down" }))
    );

    expect(await checkHealth("/cart/health")).toBe("up");
    expect(await checkHealth("/cart/health")).toBe("degraded");
    expect(await checkHealth("/products/health")).toBe("down");
  });
});
