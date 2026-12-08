# Operations runbook

## Health and telemetry

`GET /api/v1/health` runs a database query and returns status and time. The managed Site access layer still applies. Owners open Monitoring to see the latest 2,000 workspace request samples in 24 hours, 5xx count, p95 handler latency, and the last 30 log entries. SSE, platform authentication traffic, and network latency are excluded. Failed requests that cannot establish workspace membership are intentionally not added to another tenant's dashboard.

The standalone Cloudflare configuration enables Worker observability. The managed provider also controls infrastructure-level logs and limits. Local logs are available through `docker compose logs app`. The REST service emits a generic structured internal-error record without credentials or request bodies.

## Initial service objectives

Targets to validate under representative load: 99.5% monthly availability, p95 ordinary task mutation below 1 second, and live update delivery within 5 seconds under normal conditions. These are targets, not measured guarantees. Create external alerts for sustained 5xx rate, readiness failure, and database/provider quota exhaustion when an alert destination is selected. No external alert recipient is configured by this repository.

## Incident procedure

1. Establish the affected version, start time, scope, and whether sign-in or application requests fail.
2. Check provider deployment status, readiness, recent errors, and D1 availability/quotas.
3. If failures follow a release, redeploy the last known-good artifact. Keep backward-compatible migrations in place.
4. If authentication fails, inspect Site access or Access issuer/audience/policy; preserve verification and tenant isolation.
5. If SSE fails, check the connection status and event endpoint, reconnect, and compare REST state. A board reload reconciles committed data.
6. Record impact, mitigation, restoration time, and follow-up actions without storing credentials.

## Backup and restore

For a separately operated Cloudflare account, establish D1's supported backup/Time Travel retention for the selected plan. Before a risky migration, export using the provider-supported D1 tooling to an encrypted, access-restricted location. For the managed Site, use available provider backup/export support; do not assume access to an independent account. Rehearse restoration into an isolated database, validate row counts and tenant relationships, and only then switch traffic. Target RPO/RTO must be chosen and proven by the operator; this release does not claim a completed restore drill.

## Rollback

Managed Site: select and redeploy the prior known-good saved version using the hosting tools. Standalone: rerun deployment for the known-good source commit or deploy its retained artifact. A code rollback does not revert database changes. Prefer expand/migrate/contract changes; restore or apply a forward repair for incompatible data changes only after reviewing impact.

## Retention and capacity

Metrics older than seven days and expired rate-limit/invitation rows are deleted in bounded batches on subsequent workspace requests. Inactive databases retain those rows until requests resume. Audit events persist for the project's life; establish an archive policy before long-term scale. SSE performs one membership read and one event query approximately every 2.5 seconds per connection; use connection counts and D1 usage to guide fan-out redesign.
