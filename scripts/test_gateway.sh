#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

BASE_URL="${GATEWAY_URL:-http://localhost:8080}"

cleanup() {
  docker compose start products >/dev/null 2>&1 || true
}
trap cleanup EXIT

check_endpoint() {
  local method="$1"
  local path="$2"
  local expected_status="$3"
  local expected_substr="$4"
  shift 4

  local headers_file body_file status
  headers_file="$(mktemp)"
  body_file="$(mktemp)"

  status="$(curl -sS -o "$body_file" -D "$headers_file" -w "%{http_code}" -X "$method" "$@" "$BASE_URL$path")"
  if [[ "$status" != "$expected_status" ]]; then
    echo "FAIL: $method $path expected HTTP $expected_status, got $status"
    cat "$body_file"
    rm -f "$headers_file" "$body_file"
    exit 1
  fi

  if [[ -n "$expected_substr" ]] && ! grep -qF "$expected_substr" "$body_file"; then
    echo "FAIL: $method $path body did not contain '$expected_substr'"
    cat "$body_file"
    rm -f "$headers_file" "$body_file"
    exit 1
  fi

  echo "PASS: $method $path -> $status"
  rm -f "$headers_file" "$body_file"
}

echo "==> Checking gateway and routed service /health endpoints"
check_endpoint GET /health 200 '"service":"gateway"'
check_endpoint GET /auth/health 200 '"service":"auth"'
check_endpoint GET /products/health 200 '"service":"products"'
check_endpoint GET /cart/health 200 '"service":"cart"'
check_endpoint GET /orders/health 200 '"service":"order"'
check_endpoint GET /payments/health 200 '"service":"payment"'

echo "==> Checking X-Served-By and X-Request-ID headers"
hdrs="$(curl -sSI -H "X-Request-ID: gw-test-123" "$BASE_URL/products")"
echo "$hdrs" | grep -qi "^x-served-by:" || { echo "FAIL: missing X-Served-By header"; exit 1; }
echo "$hdrs" | grep -qi "^x-request-id: gw-test-123" || { echo "FAIL: X-Request-ID was not preserved"; exit 1; }
echo "PASS: X-Served-By and X-Request-ID headers forwarded"

echo "==> Checking /internal/* and /metrics are blocked with 404"
check_endpoint POST /internal/stock/reserve 404 '"Not found"'
check_endpoint POST /internal/orders/1/confirm 404 '"Not found"'
check_endpoint DELETE /internal/cart/1 404 '"Not found"'
check_endpoint GET /metrics 404 '"Not found"'
check_endpoint GET /auth/metrics 404 '"Not found"'
check_endpoint GET /products/metrics 404 '"Not found"'
check_endpoint GET /cart/metrics 404 '"Not found"'
check_endpoint GET /orders/metrics 404 '"Not found"'
check_endpoint GET /payments/metrics 404 '"Not found"'

echo "==> Obtaining JWT via gateway for /cart test"
PYTHON_BIN="$(command -v python3 || command -v python)"
email="gwtest_$(date +%s)@shop.com"
curl -sS -X POST "$BASE_URL/auth/register" -H "Content-Type: application/json" \
  -d "{\"email\":\"$email\",\"password\":\"password123\"}" >/dev/null || true
token="$(curl -sS -X POST "$BASE_URL/auth/login" -H "Content-Type: application/json" \
  -d "{\"email\":\"$email\",\"password\":\"password123\"}" | "$PYTHON_BIN" -c "import sys,json;print(json.load(sys.stdin)['access_token'])")"

echo "==> Stopping products to verify JSON 503 while /cart still works"
docker compose stop products >/dev/null
check_endpoint GET /products 503 '"products is currently unavailable"'
check_endpoint GET /cart 200 '"items"' -H "Authorization: Bearer $token"
check_endpoint GET /cart/health 200 '"service":"cart"'

echo "==> Restarting products and confirming recovery"
docker compose start products >/dev/null
for _ in $(seq 1 15); do
  if [[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/products/health")" == "200" ]]; then
    break
  fi
  sleep 1
done
check_endpoint GET /products/health 200 '"service":"products"'
echo "All gateway checks passed."
