# Operations

Check `/api/v1/health` first. A successful result shows the service can reach PostgreSQL. If readiness fails, check Render logs, service status, the Neon project, and `DATABASE_URL`. Avoid logging connection strings or session tokens.

The owner’s Monitoring screen summarizes up to 2,000 workspace API requests from the last 24 hours. It reports 5xx responses, handler p95, and the 30 newest records. Stream, monitoring, and anonymous traffic are outside these workspace metrics. API errors include an `X-Request-Id` that correlates with structured HTTP error logs. A 15-minute maintenance job deletes expired data in bounded batches.

Roll back in Render to a compatible healthy image if a release breaks. The handoff migration expires the original unbound invitations. The previous release cannot issue invitations against the new schema. For a data incident, restore to a separate Neon branch or database where the plan permits it, verify tenant relationships, and switch the connection only after validation. The scheduled GitHub workflow exercises dump and restore on disposable PostgreSQL with synthetic data.

Free-tier compute can have cold starts or restarts. Event connections rotate and resume from the last event ID. Task events carry the current task or a deletion marker. Other changes trigger a fresh workspace snapshot. When configured with a direct event connection, PostgreSQL notifications wake Relay and a periodic query covers missed notifications. Monitor Neon consumption before increasing usage.
