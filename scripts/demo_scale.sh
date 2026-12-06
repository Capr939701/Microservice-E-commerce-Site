#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

if command -v python3 >/dev/null 2>&1; then
  PY=python3
else
  PY=python
fi

mkdir -p loadtest-results
USERS="${USERS:-24}"
SPAWN_RATE="${SPAWN_RATE:-6}"
DURATION="${DURATION:-20s}"
BASE_URL="${GATEWAY_URL:-http://localhost:8080}"

cleanup() {
  echo "==> Scaling products back to 1 replica"
  docker compose up -d --scale products=1 >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> Scaling products to 3 replicas (dropping fixed host port 8002)"
docker compose -f docker-compose.yml -f docker-compose.scale.yml up -d --scale products=3
sleep 5

echo "==> Sending 30 requests through gateway to verify round-robin X-Served-By"
counts_file="$(mktemp)"
for _ in $(seq 1 30); do
  curl -sSI "$BASE_URL/products" | grep -i "^x-served-by:" | awk '{print $2}' | tr -d '\r' >> "$counts_file"
  sleep 0.2
done
echo "Responses per replica:"
sort "$counts_file" | uniq -c
rm -f "$counts_file"

echo "==> Running Locust load test (USERS=$USERS, SPAWN_RATE=$SPAWN_RATE, DURATION=$DURATION)"
RUN_NAME="scale3" USERS="$USERS" SPAWN_RATE="$SPAWN_RATE" DURATION="$DURATION" \
  docker compose --profile loadtest run --rm --no-deps loadtest || true

echo "==> Docker stats snapshot"
docker stats --no-stream

echo "==> Load test summary (scale3_stats.csv)"
"$PY" -c "
import csv
with open('loadtest-results/scale3_stats.csv', newline='') as f:
    for row in csv.DictReader(f):
        if row['Name'] == 'Aggregated':
            reqs = int(row['Request Count'])
            fails = int(row['Failure Count'])
            err_rate = (fails / reqs * 100.0) if reqs else 0.0
            print(f'Requests: {reqs}, Failures: {fails} ({err_rate:.2f}%), RPS: {row[\"Requests/s\"]}')
            print(f'p50: {row[\"50%\"]} ms, p95: {row[\"95%\"]} ms, p99: {row[\"99%\"]} ms')
"
