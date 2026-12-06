# Benchmarks & Scaling Thresholds

## Scaling & Alerting Thresholds

| Signal | Threshold | Action |
|---|---|---|
| CPU utilization | `> 70%` sustained | Scale out (add replicas) |
| Request latency (`p95`) | `> 500 ms` | Scale out / investigate bottleneck |
| CPU utilization | `< 30%` sustained | Scale in (reduce replicas) |
| HTTP error rate | `> 2%` | Alert / investigate failing dependency or service |

## 1-Replica vs 3-Replica Load Test (`products` service)

Workload (`tests/load/locustfile.py`): `USERS=24`, `SPAWN_RATE=6`, `DURATION=20s` (`BrowseUser` weight `8`, `CartUser` weight `3`, `OrderUser` weight `1`) via the Nginx gateway (`http://gateway:80`).

| Metric | 1 `products` replica (`scale1`) | 3 `products` replicas (`scale3`) | Notes |
|---|---|---|---|
| Total requests (CSV) | 881 | 893 (`907` stdout) | 20s run with think-time waits (`0.2s–1.5s`) |
| Throughput (`RPS`) | 45.10 req/s | 46.61 req/s | Paced by virtual-user think time |
| Error rate | 0.00% (`0` failures) | 0.00% (`0` failures) | Zero failed requests |
| Aggregated `p50` | 13 ms | 11 ms | Across all endpoints |
| Aggregated `p95` | 80 ms | 77 ms | Includes `POST /orders`, `/payments/verify`, `/auth/*` |
| Aggregated `p99` | 300 ms | 300 ms | Driven by bcrypt on initial `/auth/register` & `/auth/login` |
| `GET /products` `p50 / p95 / p99` | 11 / 35 / 95 ms | 10 / 16 / 33 ms | >2x lower tail latency at `p95` and `p99` |
| `GET /products/{id}` `p50 / p95 / p99` | 11 / 34 / 94 ms | 10 / 15 / 39 ms | Evenly split across replicas |
| 30-request `X-Served-By` split | `30` on 1 container | `10 / 10 / 10` across 3 containers | Verified round-robin via Docker DNS |
| `products` memory / net I/O | `60.78 MiB` (`1.09 MB / 1.08 MB`) | `~61.4 MiB` each (`~385 kB` each) | `docker stats --no-stream` post-run snapshot |

> **Note on machine specs:** Recorded on a development laptop (`13th Gen Intel Core i5-13420H`, 8 cores / 12 threads, `15.6 GB` RAM, Windows + Docker Desktop WSL2). Laptop numbers are **relative** (comparing 1 vs 3 replicas under the same harness) and do not represent production capacity.
