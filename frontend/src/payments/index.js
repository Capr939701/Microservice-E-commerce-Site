import { mockProvider } from "./mock";
import { razorpayProvider } from "./razorpay";

export function getPaymentProvider(
  providerName = import.meta.env.VITE_PAYMENT_PROVIDER || "mock"
) {
  const normalized = String(providerName).toLowerCase();
  if (normalized === "mock") {
    return mockProvider;
  }
  if (normalized === "razorpay") {
    return razorpayProvider;
  }
  throw new Error(`Unsupported payment provider: ${providerName}`);
}
