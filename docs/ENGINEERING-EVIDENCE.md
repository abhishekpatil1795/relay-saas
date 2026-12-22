# Engineering Evidence

This record maps Relay to observable evidence a reviewer can run or inspect. See the [problem and alternatives](UNDERSTAND.md). Add the entrant's firsthand example and workshop date before submission.

## 1. Understand

**Problem:** small teams lose context across chat, spreadsheets, and status meetings; owners cannot quickly tell what changed or whether the service is healthy.

**Evidence:** the product scope and user roles in [`LIFECYCLE.md`](LIFECYCLE.md), the starter-task onboarding flow, and the activity history in the application.

## 2. Plan

**Decisions:** owner/editor/viewer permissions, isolated projects, invitations, optimistic task versions, ordered activity events, and an owner-only monitoring view.

**Evidence:** [`LIFECYCLE.md`](LIFECYCLE.md), [`public/openapi.json`](../public/openapi.json), and the role checks in `server/`.

**Design within Plan**

**Architecture:** React client → Express REST server → PostgreSQL (Neon in production), with server-sent events for live activity and GitHub Actions for verification.

**Evidence:** the architecture diagram and data-boundary explanation in [`LIFECYCLE.md`](LIFECYCLE.md).

## 3. Build

**Implemented:** email/password sessions, workspace membership, task board, invitations, audit history, SSE updates, metrics, OpenAPI docs, Docker, and Render/Neon deployment configuration.

**Evidence:** `src/`, `server/`, `Dockerfile`, `compose.yaml`, `render.yaml`, and the commit history on `main`.

## 4. Test

**Checks:** integration tests cover secure cookies, same-origin writes, workspace isolation, invitations, role enforcement, version conflicts, event streaming, telemetry, and session invalidation. CI also runs the production build, PostgreSQL service, smoke checks, and a container build.

**Evidence:** `tests/` and [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

## 5. Review

Reviewed the supplied findings and addressed partial updates, rate-limit scope, invitation binding, member-email visibility, and dependency risk. See the changes in `server/`, the integration test assertions, and the limitations in [SECURITY.md](../SECURITY.md).

## 6. Deploy

**Release path:** merge to `main` → GitHub Actions checks → Docker image build → Render deployment. Neon supplies the managed PostgreSQL connection.

**Evidence:** [`DEPLOYMENT.md`](DEPLOYMENT.md), `render.yaml`, and the successful Actions checks linked from the README badge.

## 7. Monitor

**Operational controls:** `/health`, `/ready`, owner monitoring, request/error counters, p95 handler latency, migration locking, security headers, and documented rollback guidance.

**Evidence:** [`OPERATIONS.md`](OPERATIONS.md) and the Monitoring view in the app.

## 8. Automate

**Automation:** migrations run on boot, CI runs on every push and pull request, production smoke checks run against the built server, and the deployment is gated on passing checks.

**Evidence:** `.github/workflows/ci.yml`, server startup migration code, `Dockerfile`, and `render.yaml`.

## Model and reasoning-effort record

The contest-readiness iteration used `gpt-6.2-sol`. The session does not expose the selected reasoning-effort setting. Historical model and effort settings have not been reconstructed. Use the workshop template and actual session records to fill those fields. The draft below records where effort was spent, independently of the configured setting.

| Stages | Scope of engineering work |
| --- | --- |
| Understand and Plan | Interpreted the review and analyzed a bounded, persistent personal cursor against alternatives. |
| Build and Test | Integrated the database, REST contract, and UI, then verified preservation of fields and authorization boundaries through HTTP tests. |
| Review and Deploy | Reduced known security exposure and provided a reproducible demo command. |
| Monitor and Automate | Added correlated HTTP errors, retention, checks, and a disposable restore drill. |

## Demonstration script

1. Register, create a project, and show the starter board.
2. Open a second window and demonstrate a task update arriving live.
3. Add a viewer and show that the viewer can follow work but cannot mutate it.
4. Trigger Monitoring, API docs, `/ready`, and the GitHub Actions run.
5. Explain the Neon connection, Render health check, migration lock, and rollback path.

## Traceability

The [lifecycle commits in the contest pull request](https://github.com/abhishekpatil1795/relay-saas/pull/1/commits) show the eight stages. [Decision records](decisions/README.md) link each stage to a commit and the tradeoff it captured. [Load results](LOAD-TEST.md) cover a local readiness smoke.
