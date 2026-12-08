# Software engineering lifecycle

## Problem and release objective

Small teams need a shared place to organize tasks without losing context across tools. Relay provides authenticated projects, clear task ownership at workspace level, a four-stage delivery board, shared activity, and operational visibility. Version 1 intentionally excludes billing and external messaging.

## Personas and user stories

| Persona | Story | Acceptance condition |
| --- | --- | --- |
| Project owner | Create a project and invite collaborators | Durable project, single-use invitation, explicit role |
| Editor | Create and move tasks | Valid task fields persist and are visible in a second session |
| Viewer | Follow progress safely | Reads succeed; every mutation returns 403 |
| Outsider | Attempt another project's URL | No task/member/metric data disclosed; 404 response |
| Concurrent editor | Save an outdated task | 409 conflict; original newer version preserved |
| Operator | Investigate failures | Real request log, server error count, p95 handler latency |

## Functional requirements

FR1 managed authentication; FR2 tenant isolation; FR3 project creation; FR4 task CRUD; FR5 search/filter/board/list; FR6 roles and invitation expiry; FR7 live event reconciliation; FR8 audit trail; FR9 monitoring; FR10 API documentation; FR11 reproducible container environment; FR12 CI and cloud delivery.

## Nonfunctional requirements

- No SQL string interpolation from user input; all values are bound parameters.
- Strict schemas, 16 KB JSON body limit, same-origin mutation checks, and a durable per-user rate limit.
- Responsive layouts, semantic buttons, labeled forms, visible focus, native modal focus management, and a non-drag status selector.
- Immutable migration history, versioned source, locked dependencies, and repeatable builds.
- No secrets in source, browser responses, request logs, or committed runtime state.

## Implementation milestones

1. Product scope, architecture decisions, relational schema, and threat boundaries.
2. REST service, transactional mutations, role enforcement, and behavioral tests.
3. Responsive React workspace, task dialogs, board/list views, and live reconciliation.
4. Monitoring, API reference, OpenAPI, and operations documentation.
5. Production bundle, Docker/Compose, GitHub Actions, cloud deployment, and release evidence.

## Verification strategy

The API suite executes the production SQL migrations on real SQLite via Node's database runtime. A thin adapter reproduces D1 prepared statements and atomic batches. It covers authentication, cross-tenant access, owner/editor/viewer permissions, stale version conflicts, invalid dates/unknown fields, body limits, CSRF checks, rate limiting, expired/reused invites, SSE output, metric recording, and rollback. Separate cryptographic tests verify valid and invalid Access JWTs. These tests do not prove remote D1 behavior under load.

The production build is smoke-tested in CI with the real local Worker emulator and a migrated database. Browser QA exercises the local sign-in flow, project creation, task creation, and visible live connectivity. Runtime results and outstanding environment-dependent checks are recorded in `VERIFICATION.md`.

## Demonstration script

1. Open the deployed app and sign in.
2. Create “Product launch” with starter tasks; identify sample data explicitly.
3. Create a high-priority task, set a due date, and change its status.
4. Open a second session for the same project; show an update appearing automatically.
5. Invite an editor/viewer; explain Site access and workspace access as separate boundaries.
6. Show activity and the owner's Monitoring view.
7. Open `/docs` and `/openapi.json`; explain If-Match conflicts.
8. Show the schema, behavioral tests, GitHub Actions runs, Dockerfile, and cloud deployment.
9. Walk through an incident and rollback using the operations guide.

## Release review and next iteration

Before a wider commercial launch: load-test expected concurrent SSE clients, establish latency/error SLO baselines, configure external alert delivery, rehearse database restoration, review dependency advisories, and independently review the authentication boundary. Prioritize notifications, assignment, pagination beyond the initial project limit, and an event fan-out layer based on real usage.
