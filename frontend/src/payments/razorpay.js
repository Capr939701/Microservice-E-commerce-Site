import { STORE_NAME } from "../config";
import { PaymentCancelledError } from "./mock";

const CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

let scriptLoadPromise = null;

function loadRazorpayCheckout() {
  if (typeof window !== "undefined" && typeof window.Razorpay === "function") {
    return Promise.resolve(window.Razorpay);
  }
  if (typeof document === "undefined") {
    return Promise.reject(new Error("Razorpay checkout requires a browser environment"));
  }
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${CHECKOUT_SCRIPT_URL}"]`);
      if (existing && typeof window.Razorpay === "function") {
        resolve(window.Razorpay);
        return;
      }
      const script = existing || document.createElement("script");
      script.src = CHECKOUT_SCRIPT_URL;
      script.async = true;
      script.onload = () => {
        if (typeof window.Razorpay === "function") {
          resolve(window.Razorpay);
        } else {
          scriptLoadPromise = null;
          reject(new Error("Razorpay checkout SDK failed to initialize"));
        }
      };
      script.onerror = () => {
        scriptLoadPromise = null;
        reject(new Error("Could not load Razorpay checkout SDK"));
      };
      if (!existing) {
        document.head.appendChild(script);
      }
    });
  }
  return scriptLoadPromise;
}

export const razorpayProvider = {
  name: "razorpay",
  async pay(payment) {
    if (!payment?.public_key || !payment?.provider_order_id) {
      throw new Error("Missing Razorpay order details from server");
    }

    const RazorpayCtor = await loadRazorpayCheckout();

    return new Promise((resolve, reject) => {
      let settled = false;

      const rzp = new RazorpayCtor({
        key: payment.public_key,
        amount: payment.amount,
        currency: "INR",
        name: STORE_NAME,
        description: `Order #${payment.order_id}`,
        order_id: payment.provider_order_id,
        handler(response) {
          if (settled) return;
          settled = true;
          resolve({
            provider_order_id: response.razorpay_order_id || payment.provider_order_id,
            provider_payment_id: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          });
        },
        modal: {
          ondismiss() {
            if (settled) return;
            settled = true;
            reject(new PaymentCancelledError());
          },
        },
      });

      rzp.open();
    });
  },
};
