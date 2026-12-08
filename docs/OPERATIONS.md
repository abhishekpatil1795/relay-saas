# Operations

Check `/api/v1/health` first. A successful result shows the service can reach PostgreSQL. If readiness fails, check Render logs, service status, the Neon project, and `DATABASE_URL`. Avoid logging connection strings or session tokens.

The owner’s Monitoring screen summarizes up to 2,000 workspace API requests from the last 24 hours. It reports 5xx responses, handler p95, and the 30 newest records. Stream traffic, anonymous traffic, and network latency are outside those metrics. Old telemetry is removed in bounded batches on later requests.

Roll back in Render to a previously healthy image if a release breaks. Database migrations remain applied during a code rollback, so schema changes should be additive. For a data incident, restore to a separate Neon branch or database where the plan permits it, verify tenant relationships, and switch the connection only after validation.

Free-tier compute can have cold starts or restarts. Load test before a broad rollout. Event connections rotate and resume, and each active connection queries PostgreSQL periodically. Monitor Neon consumption before increasing usage.
