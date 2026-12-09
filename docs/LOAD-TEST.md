# Readiness load smoke

Run on December 9, 2026 with k6 v2.4.0 against the local in-memory demo. Four virtual users sent requests to `/ready` for 20 seconds.

| Metric | Observed |
| --- | --- |
| Readiness checks | 32/32 passed |
| HTTP failures | 0 |
| HTTP duration p95 | 7.86 ms |
| Request rate | 1.60/s |

This run measures a lightweight readiness probe on one developer machine. It does not establish cloud capacity, concurrent task throughput, or a production latency target.

Run `k6 run tests/load/ready.js` with the demo at port 3400. Set `RELAY_URL` to override the base URL.
