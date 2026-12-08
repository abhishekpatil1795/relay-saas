# Architecture and design decisions

## Request path

```mermaid
flowchart LR
  U[Browser] --> G[Managed authentication gateway]
  G --> W[Cloudflare Worker / Vinext]
  W --> R[React pages]
  W --> A[REST API / strict validation / membership checks]
  A --> D[(D1 SQL database)]
  D --> E[Persisted audit events]
  E --> S[SSE stream]
  S --> U
  A --> M[Request metrics]
  M --> O[Owner monitoring dashboard]
```

## Data model

```mermaid
erDiagram
  USERS ||--o{ MEMBERS : joins
  WORKSPACES ||--o{ MEMBERS : contains
  WORKSPACES ||--o{ TASKS : owns
  WORKSPACES ||--o{ EVENTS : records
  WORKSPACES ||--o{ INVITES : grants
  WORKSPACES ||--o{ METRICS : observes
```

`users.id` is the provider's stable subject, never the email address. `members` has a composite workspace/user key. Tasks carry an integer version; updates predicate on both workspace and version. Event IDs are monotonically increasing and indexed with workspace ID. Invitation tokens are high-entropy random values; only their SHA-256 digest is stored. Request metrics contain method, route category, status, duration, and timestamp, without payloads or credentials.

## ADR 001 — Edge server and managed SQL

Use the supplied Vinext/Workers runtime and D1 to deploy a real server and database through the available hosting integration. This removes container orchestration from production operations. Tradeoffs: provider coupling, beta framework maturity, and D1 limits. Docker reproduces the Worker runtime locally; it does not imply Kubernetes or a hosted Docker cluster.

## ADR 002 — Delegate authentication, implement authorization

The managed gateway owns sign-in and session security. Application code checks workspace membership for every data operation. Never expose the default Worker directly outside that trusted boundary. The standalone deployment sets `AUTH_MODE=cloudflare-access` and verifies the Access assertion’s RS256 signature, issuer, audience, expiration, subject, and email; client-supplied identity headers are removed before injecting verified identity.

## ADR 003 — Persisted event stream

SSE is sufficient for task-board invalidation: clients primarily receive updates and use REST for commands. Poll committed events every 2.5 seconds, reconnect after about 55 seconds, and resume using Last-Event-ID. Each poll rechecks membership. A disconnected browser cannot receive phantom in-memory events; updates survive Worker restarts. Cost scales with connected browsers. At larger scale, replace polling with a fan-out service or Durable Objects.

## ADR 004 — Optimistic concurrency and atomic audit

Updates and deletes require If-Match. The SQL mutation includes the version predicate. The audit insert follows in the same D1 batch and uses SQLite `changes()` so a rejected mutation produces no false audit event. Workspace creation, membership, and starter tasks use a transaction. D1 batch transactions commit together or roll back together: [Cloudflare documentation](https://developers.cloudflare.com/d1/worker-api/d1-database/).

## ADR 005 — Explicit bounded scope

The initial project targets small teams: 20 owner projects, 1,000 tasks per project, 50 displayed activity records, 60 mutations per user/minute. Project/task quotas are product limits rather than billing guarantees; concurrent creates can transiently exceed the prechecked quota. Request monitoring is workspace-scoped application telemetry, not a substitute for infrastructure observability.
