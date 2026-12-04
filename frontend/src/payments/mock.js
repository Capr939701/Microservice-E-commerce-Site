let modalOpener = null;

export class PaymentCancelledError extends Error {
  constructor() {
    super("Payment cancelled");
    this.name = "PaymentCancelledError";
    this.cancelled = true;
  }
}

export function registerMockModalOpener(opener) {
  modalOpener = opener;
  return () => {
    if (modalOpener === opener) {
      modalOpener = null;
    }
  };
}

export const mockProvider = {
  name: "mock",
  async pay(payment) {
    if (typeof modalOpener !== "function") {
      throw new Error("Mock payment modal is not mounted");
    }
    return modalOpener(payment);
  },
};
