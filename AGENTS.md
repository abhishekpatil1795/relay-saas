# Relay engineering guide

## Purpose

Relay is a focused team workspace for small teams that lose time to scattered task updates, unclear ownership, and missed handoffs. The product keeps projects, roles, task changes, and operational signals in one place.

## Working agreement

- Keep authorization checks on the server; the UI is never the security boundary.
- Scope every project, task, invitation, and event query to the authenticated workspace membership.
- Make task mutations version-aware and write the audit event in the same database transaction.
- Preserve the existing REST contract and update `public/openapi.json` when an endpoint changes.
- Run `npm test` and `npm run build` before committing. Docker and Render changes must keep `/health` and `/ready` working.
- Prefer small, reviewable commits that explain the lifecycle stage or user problem they address.

## Repository map

- `src/` — React and TypeScript client
- `server/` — Express API, sessions, migrations, and telemetry
- `tests/` — integration and smoke coverage
- `docs/` — lifecycle, deployment, operations, and contest evidence
- `.github/workflows/` — CI and delivery automation

## Definition of done

A change is complete when it is covered by an automated check where practical, documented when it changes behavior or operations, passes the production build, and can be demonstrated from the public deployment or the documented Docker command.
