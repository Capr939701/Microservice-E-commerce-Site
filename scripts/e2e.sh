#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

BASE_URL="${GATEWAY_URL:-http://localhost:8080}"

if command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo "FAIL: python3 (or python) is required for JSON parsing" >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "FAIL: .env file not found in $REPO_ROOT" >&2
  exit 1
fi

read_env_var() {
  local key="$1"
  local val
  val="$(grep -E "^${key}=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
  if [[ -z "$val" ]]; then
    echo "FAIL: $key is missing or empty in .env" >&2
    exit 1
  fi
  printf '%s' "$val"
}

ADMIN_EMAIL="$(read_env_var ADMIN_EMAIL)"
ADMIN_PASSWORD="$(read_env_var ADMIN_PASSWORD)"

RESP_BODY=""
RESP_STATUS=""

call_api() {
  local method="$1"
  local path="$2"
  local expected_status="$3"
  shift 3

  local tmp
  tmp="$(mktemp)"
  RESP_STATUS="$(curl -sS -o "$tmp" -w "%{http_code}" -X "$method" "$@" "$BASE_URL$path")"
  RESP_BODY="$(cat "$tmp")"
  rm -f "$tmp"

  if [[ "$RESP_STATUS" != "$expected_status" ]]; then
    echo "FAIL: $method $path expected HTTP $expected_status, got $RESP_STATUS" >&2
    echo "Response: $RESP_BODY" >&2
    exit 1
  fi
}

json_get() {
  local expr="$1"
  printf '%s' "$RESP_BODY" | "$PY" -c "import sys, json; data = json.load(sys.stdin); print($expr)"
}

assert_eq() {
  local actual="$1"
  local expected="$2"
  local label="$3"
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL: $label — expected '$expected', got '$actual'" >&2
    exit 1
  fi
}

echo "==> 1. Registering random user and logging in"
RAND_EMAIL="e2e_$(date +%s)_$$@shop.com"
USER_PASS="Password@123"
call_api POST /auth/register 201 -H "Content-Type: application/json" \
  -d "{\"email\":\"$RAND_EMAIL\",\"password\":\"$USER_PASS\"}"

call_api POST /auth/login 200 -H "Content-Type: application/json" \
  -d "{\"email\":\"$RAND_EMAIL\",\"password\":\"$USER_PASS\"}"
USER_TOKEN="$(json_get "data['access_token']")"
echo "PASS: User registered and logged in ($RAND_EMAIL)"

echo "==> 2. Logging in as admin from .env"
call_api POST /auth/login 200 -H "Content-Type: application/json" \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}"
ADMIN_TOKEN="$(json_get "data['access_token']")"
assert_eq "$(json_get "data['role']")" "admin" "admin login role"
echo "PASS: Admin logged in"

echo "==> 3. Verifying gateway security (/internal/* -> 404, user POST /products -> 403)"
call_api POST /internal/stock/reserve 404 -H "Content-Type: application/json" -d '{"items":[{"product_id":1,"qty":1}]}'
call_api GET /internal/orders/1 404
call_api POST /products 403 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Forbidden Item","price":100,"stock":5}'
echo "PASS: /internal/* returns 404 and user POST /products returns 403"

echo "==> 4. Recording product 1 stock"
call_api GET /products/1 200
INITIAL_STOCK="$(json_get "data['stock']")"
if (( INITIAL_STOCK < 2 )); then
  echo "FAIL: Product 1 stock ($INITIAL_STOCK) is below 2; cannot run E2E checkout test" >&2
  exit 1
fi
echo "PASS: Product 1 initial stock = $INITIAL_STOCK"

echo "==> 5. Running happy-path checkout + payment (success)"
call_api POST /cart/items 201 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d '{"product_id":1,"qty":2}'
call_api POST /orders 201 -H "Authorization: Bearer $USER_TOKEN"
ORDER_ID="$(json_get "data['id']")"
assert_eq "$(json_get "data['status']")" "PENDING" "new order status"

call_api POST /payments/create 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"order_id\":$ORDER_ID}"
PAYMENT_ID="$(json_get "data['payment_id']")"
PROVIDER_ORDER_ID="$(json_get "data['provider_order_id']")"

call_api POST /payments/mock/simulate 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"payment_id\":$PAYMENT_ID,\"outcome\":\"success\"}"
PROVIDER_PAYMENT_ID="$(json_get "data['provider_payment_id']")"
SIGNATURE="$(json_get "data['signature']")"

call_api POST /payments/verify 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"provider_order_id\":\"$PROVIDER_ORDER_ID\",\"provider_payment_id\":\"$PROVIDER_PAYMENT_ID\",\"signature\":\"$SIGNATURE\"}"
assert_eq "$(json_get "data['status']")" "PAID" "verify success payment status"

call_api GET "/orders/$ORDER_ID" 200 -H "Authorization: Bearer $USER_TOKEN"
assert_eq "$(json_get "data['status']")" "CONFIRMED" "order status after payment success"

call_api GET /cart 200 -H "Authorization: Bearer $USER_TOKEN"
assert_eq "$(json_get "len(data['items'])")" "0" "cart item count after confirmation"

call_api GET /products/1 200
AFTER_SUCCESS_STOCK="$(json_get "data['stock']")"
EXPECTED_AFTER_SUCCESS=$((INITIAL_STOCK - 2))
assert_eq "$AFTER_SUCCESS_STOCK" "$EXPECTED_AFTER_SUCCESS" "product 1 stock after confirmed order"
echo "PASS: Order #$ORDER_ID CONFIRMED, cart empty, stock dropped $INITIAL_STOCK -> $AFTER_SUCCESS_STOCK"

echo "==> 6. Running failure-path checkout + payment (simulate failure)"
call_api POST /cart/items 201 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d '{"product_id":1,"qty":2}'
call_api POST /orders 201 -H "Authorization: Bearer $USER_TOKEN"
FAIL_ORDER_ID="$(json_get "data['id']")"

call_api POST /payments/create 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"order_id\":$FAIL_ORDER_ID}"
FAIL_PAYMENT_ID="$(json_get "data['payment_id']")"
FAIL_PROVIDER_ORDER_ID="$(json_get "data['provider_order_id']")"

call_api POST /payments/mock/simulate 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"payment_id\":$FAIL_PAYMENT_ID,\"outcome\":\"failure\"}"
FAIL_PROVIDER_PAYMENT_ID="$(json_get "data['provider_payment_id']")"
FAIL_SIGNATURE="$(json_get "data['signature']")"

call_api POST /payments/verify 200 -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"provider_order_id\":\"$FAIL_PROVIDER_ORDER_ID\",\"provider_payment_id\":\"$FAIL_PROVIDER_PAYMENT_ID\",\"signature\":\"$FAIL_SIGNATURE\"}"
assert_eq "$(json_get "data['status']")" "FAILED" "verify failure payment status"

call_api GET "/orders/$FAIL_ORDER_ID" 200 -H "Authorization: Bearer $USER_TOKEN"
assert_eq "$(json_get "data['status']")" "FAILED" "order status after payment failure"

call_api GET /products/1 200
AFTER_FAIL_STOCK="$(json_get "data['stock']")"
assert_eq "$AFTER_FAIL_STOCK" "$AFTER_SUCCESS_STOCK" "product 1 stock restored after failed order"
echo "PASS: Order #$FAIL_ORDER_ID FAILED and stock restored to $AFTER_FAIL_STOCK"

# Clean up test cart and check admin token works on /admin/orders
call_api DELETE /cart 200 -H "Authorization: Bearer $USER_TOKEN"
call_api GET /admin/orders 200 -H "Authorization: Bearer $ADMIN_TOKEN"

echo "All E2E checks passed."
