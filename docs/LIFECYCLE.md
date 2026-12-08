# Engineering lifecycle

## Requirements

An owner can create a project, invite collaborators, and inspect monitoring. An editor can create and update tasks. A viewer can follow work without changing it. Separate projects keep data isolated even when someone knows an ID. Concurrent edits report a version conflict.

## Architecture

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

## Verification and delivery

GitHub Actions starts PostgreSQL 17, runs integration tests and the production build, then smoke-tests the real server. A second job builds a Docker image and publishes it to GitHub Container Registry on pushes to main. Once the Render Blueprint is connected, Render deploys after the checks pass. Each web process applies outstanding migrations under a PostgreSQL transaction lock before opening its HTTP port.

The integration suite covers sign-in, secure cookies, session rotation, same-origin writes, workspace isolation, invitation redemption, task-version conflicts, event streaming, telemetry, and session invalidation. Local testing can use an embedded PostgreSQL engine. Cloud verification uses the procedure in [DEPLOYMENT.md](DEPLOYMENT.md).

## Demonstration

1. Register and create a project with starter tasks.
2. Add a task, edit its priority and move it to review.
3. Show the change appear in another window, then inspect the activity history.
4. Add a viewer and demonstrate that their board is read-only.
5. Open Monitoring, the API docs, and the GitHub Actions run. Explain the migration, health check, and rollback path.
