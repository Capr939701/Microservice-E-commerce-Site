import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError, api } from "../api/client";
import { OrdersPage } from "../pages/OrdersPage";
import { getPaymentProvider } from "./index";

const PENDING_ORDER = {
  id: 7,
  user_id: 1,
  total: 1598.0,
  status: "PENDING",
  created_at: "2026-12-04T12:00:00Z",
  updated_at: "2026-12-04T12:00:00Z",
  items: [{ product_id: 1, name: "Mouse", unit_price: 799.0, qty: 2, line_total: 1598.0 }],
};

function renderOrdersPage() {
  return render(
    <MemoryRouter>
      <OrdersPage />
    </MemoryRouter>
  );
}

describe("Frontend payment flow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("opens Razorpay checkout with mocked SDK and handles dismissal cleanly", async () => {
    const provider = getPaymentProvider("razorpay");

    await expect(provider.pay({ payment_id: 1 })).rejects.toThrow("Missing Razorpay order details");

    let capturedOpts = null;
    window.Razorpay = vi.fn().mockImplementation((opts) => {
      capturedOpts = opts;
      return {
        open: () => {
          opts.handler({
            razorpay_order_id: "order_rzp_1",
            razorpay_payment_id: "pay_rzp_1",
            razorpay_signature: "sig_rzp_1",
          });
        },
      };
    });

    const result = await provider.pay({
      payment_id: 1,
      order_id: 7,
      amount: 159800,
      provider_order_id: "order_rzp_1",
      public_key: "rzp_test_mock_only",
    });
    expect(capturedOpts.key).toBe("rzp_test_mock_only");
    expect(capturedOpts.amount).toBe(159800);
    expect(result).toEqual({
      provider_order_id: "order_rzp_1",
      provider_payment_id: "pay_rzp_1",
      signature: "sig_rzp_1",
    });

    window.Razorpay = vi.fn().mockImplementation((opts) => ({
      open: () => opts.modal.ondismiss(),
    }));
    await expect(
      provider.pay({
        payment_id: 1,
        order_id: 7,
        amount: 159800,
        provider_order_id: "order_rzp_1",
        public_key: "rzp_test_mock_only",
      })
    ).rejects.toMatchObject({ cancelled: true });

    delete window.Razorpay;
  });

  it("completes payment successfully via Test payment modal", async () => {
    vi.spyOn(api, "getOrders").mockResolvedValue([PENDING_ORDER]);
    vi.spyOn(api, "createPayment").mockResolvedValue({
      payment_id: 10,
      provider_order_id: "mock_order_abc",
      amount: 159800,
      provider: "mock",
    });
    vi.spyOn(api, "simulateMockPayment").mockResolvedValue({
      payment_id: 10,
      provider_order_id: "mock_order_abc",
      provider_payment_id: "mock_pay_123",
      signature: "valid_sig",
    });
    vi.spyOn(api, "verifyPayment").mockResolvedValue({
      payment_id: 10,
      order_id: 7,
      status: "PAID",
      provider: "mock",
      provider_order_id: "mock_order_abc",
      provider_payment_id: "mock_pay_123",
    });
    vi.spyOn(api, "getOrder").mockResolvedValue({ ...PENDING_ORDER, status: "CONFIRMED" });

    renderOrdersPage();
    await screen.findByText("Order #7");

    fireEvent.click(screen.getByRole("button", { name: "Pay" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByText("Test payment")).toBeInTheDocument();
    expect(within(modal).getByText("Order #7")).toBeInTheDocument();
    expect(within(modal).getByText("₹1598.00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pay successfully" }));

    await waitFor(() => {
      expect(screen.getByText("CONFIRMED")).toBeInTheDocument();
      expect(screen.getByText("Order #7 is confirmed.")).toBeInTheDocument();
    });
  });

  it("marks order FAILED and shows shop link on invalid signature / failure simulation", async () => {
    vi.spyOn(api, "getOrders").mockResolvedValue([PENDING_ORDER]);
    vi.spyOn(api, "createPayment").mockResolvedValue({
      payment_id: 11,
      provider_order_id: "mock_order_fail",
      amount: 159800,
      provider: "mock",
    });
    vi.spyOn(api, "simulateMockPayment").mockResolvedValue({
      payment_id: 11,
      provider_order_id: "mock_order_fail",
      provider_payment_id: "mock_pay_bad",
      signature: "invalid_sig",
    });
    vi.spyOn(api, "verifyPayment").mockResolvedValue({
      payment_id: 11,
      order_id: 7,
      status: "FAILED",
      provider: "mock",
      provider_order_id: "mock_order_fail",
      provider_payment_id: "mock_pay_bad",
    });
    vi.spyOn(api, "getOrder").mockResolvedValue({ ...PENDING_ORDER, status: "FAILED" });

    renderOrdersPage();
    await screen.findByText("Order #7");

    fireEvent.click(screen.getByRole("button", { name: "Pay" }));
    await screen.findByText("Test payment");
    fireEvent.click(screen.getByRole("button", { name: "Simulate failure" }));

    await waitFor(() => {
      expect(screen.getByText("FAILED")).toBeInTheDocument();
      expect(screen.getAllByText("Payment failed, items were released").length).toBeGreaterThan(0);
      expect(screen.getByRole("link", { name: "Back to Shop" })).toHaveAttribute("href", "/shop");
    });
  });

  it("shows friendly message when Payments service is down", async () => {
    vi.spyOn(api, "getOrders").mockResolvedValue([PENDING_ORDER]);
    vi.spyOn(api, "createPayment").mockRejectedValue(
      new ApiError(503, "payment is currently unavailable")
    );

    renderOrdersPage();
    await screen.findByText("Order #7");

    fireEvent.click(screen.getByRole("button", { name: "Pay" }));

    await screen.findByText(
      "Payments are temporarily unavailable. Your order is saved; try again shortly."
    );
    expect(screen.getByText("PENDING")).toBeInTheDocument();
  });

  it("shows Retry verification when verify returns 503 and succeeds on retry", async () => {
    vi.spyOn(api, "getOrders").mockResolvedValue([PENDING_ORDER]);
    vi.spyOn(api, "createPayment").mockResolvedValue({
      payment_id: 12,
      provider_order_id: "mock_order_retry",
      amount: 159800,
      provider: "mock",
    });
    vi.spyOn(api, "simulateMockPayment").mockResolvedValue({
      payment_id: 12,
      provider_order_id: "mock_order_retry",
      provider_payment_id: "mock_pay_retry",
      signature: "valid_sig",
    });
    const verifySpy = vi
      .spyOn(api, "verifyPayment")
      .mockRejectedValueOnce(new ApiError(503, "Order service unavailable"))
      .mockResolvedValueOnce({
        payment_id: 12,
        order_id: 7,
        status: "PAID",
        provider: "mock",
        provider_order_id: "mock_order_retry",
        provider_payment_id: "mock_pay_retry",
      });
    vi.spyOn(api, "getOrder").mockResolvedValue({ ...PENDING_ORDER, status: "CONFIRMED" });

    renderOrdersPage();
    await screen.findByText("Order #7");

    fireEvent.click(screen.getByRole("button", { name: "Pay" }));
    await screen.findByText("Test payment");
    fireEvent.click(screen.getByRole("button", { name: "Pay successfully" }));

    const retryBtn = await screen.findByRole("button", { name: "Retry verification" });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("CONFIRMED")).toBeInTheDocument();
    });
  });
});
