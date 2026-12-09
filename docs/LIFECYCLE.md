# Engineering lifecycle

## Understand

See the [handoff problem and alternatives](UNDERSTAND.md).

## Plan

An owner can create a project, invite collaborators, and inspect monitoring. An editor can create and update tasks. A viewer can follow work without changing it. Separate projects keep data isolated even when someone knows an ID. Concurrent edits report a version conflict.

## Build

```mermaid
flowchart LR
  Browser["React workspace"] --> Server["Express web and REST server"]
  Server --> Sessions["Session, Origin, and role checks"]
  Sessions --> DB[("Neon PostgreSQL")]
  DB --> Events["Ordered audit events"]
  Events -->|Server-Sent Events| Browser
  Server --> Metrics["Owner monitoring dashboard"]
  Repo["GitHub main"] --> CI["Tests, production smoke, Docker build"]
  CI --> Deploy["Render checks-pass deployment"]
```

A user has memberships in multiple workspaces. A membership carries the role. Tasks and invitations are scoped to their workspace. Invitations store a digest and are consumed inside the joining transaction. Task edits and audit entries commit together. The event stream reads those events and clients reconcile by fetching the current board.

## Test

GitHub Actions starts PostgreSQL 17, runs integration tests and the production build, then smoke-tests the real server. A second job builds a Docker image and publishes it to GitHub Container Registry on pushes to main. Once the Render Blueprint is connected, Render deploys after the checks pass. Each web process applies outstanding migrations under a PostgreSQL transaction lock before opening its HTTP port.

The integration suite covers authentication, session rotation, same-origin writes, workspace isolation, invitation redemption, patch preservation, limits, handoff checkpoints, comments, exports, event replay, and telemetry. Chromium covers live updates across tabs and review acknowledgement across reloads.

## Review

The task contract separates creation defaults from partial updates. Workspace caps serialize concurrent inserts, member data omits email addresses, and invitation links bind access to the intended account.

## Deploy

Run the embedded local release or deploy the Docker image. Cloud verification uses [DEPLOYMENT.md](DEPLOYMENT.md).

## Monitor

Readiness checks PostgreSQL. Workspace metrics are available to owners, and error logs correlate through request IDs. See [OPERATIONS.md](OPERATIONS.md).

## Automate

GitHub Actions audits dependencies and runs tests. Dependabot proposes updates. A scheduled job restores a synthetic backup into a second database and verifies the restored rows.

## Demonstration

1. Register and create a project with starter tasks.
2. Add a task, edit its priority and move it to review.
3. Show the change appear in another window, then inspect the activity history.
4. Add a viewer and demonstrate that their board is read-only.
5. Open Monitoring, the API docs, and the GitHub Actions run. Explain the migration, health check, and rollback path.
