# ADR 0004: Payment provider interface (MockProvider and RazorpayProvider stub)

**Status:** Accepted

**Context:** Integrating live Razorpay checkout requires merchant keys and external callbacks, while local demos and automated tests need deterministic payment success and failure flows without calling external APIs.

**Decision:** Define a `PaymentProvider` interface (`create_order(amount_paise, receipt) -> provider_order_id` and `verify_signature(provider_order_id, payment_id, signature) -> bool`) selected at runtime via `PAYMENT_PROVIDER=mock|razorpay`:
- `MockProvider` generates `mock_order_<uuid>` IDs and verifies signatures using real HMAC-SHA256 over `"{provider_order_id}|{payment_id}"` with `MOCK_PAYMENT_SECRET` and `hmac.compare_digest`.
- `/payments/mock/simulate` is enabled only when `PAYMENT_PROVIDER=mock` (`404` otherwise) to produce valid or deliberately invalid signatures for demos and tests.
- `RazorpayProvider` is a stub raising `NotImplementedError` so real Razorpay integration can drop in later without changing Payment routes, DB models, or Order saga calls.

**Consequences:**
- Good: signature verification logic, `X-Internal-Key` Order callbacks, and idempotent payment verification are exercised identically to a real gateway.
- Bad: switching to real Razorpay still requires implementing `RazorpayProvider` with Razorpay SDK/HTTP calls and webhook/checkout credentials.

**Alternatives considered:** hardcoding mock logic directly inside route handlers (harder to swap cleanly for Razorpay later).
