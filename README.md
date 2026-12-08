# Relay

**A little clarity. A lot of progress.**

A full-stack, multi-tenant project workspace with secure sign-in, live task boards, a versioned REST API, SQL persistence, role-based access, and an operations dashboard.

[![CI](https://github.com/abhishekpatil1795/relay-saas/actions/workflows/ci.yml/badge.svg)](https://github.com/abhishekpatil1795/relay-saas/actions/workflows/ci.yml)

**App:** https://relay-workspace-dec08.resplendenthoney5.chatgpt.site  
**API reference:** `/docs` · **OpenAPI:** `/openapi.json`

The hosted Site is owner-private by default. Additional users need Site access **and** an application workspace invitation. This repository contains the complete application and deployment configuration; no credentials or runtime data are committed.

## What you can do

- Sign in using the hosting platform’s managed ChatGPT authentication.
- Create projects with optional, clearly identified starter tasks.
- Create, edit, delete, search, and filter tasks; switch between board and list views.
- Move cards by dragging on desktop or by changing their status in the accessible task dialog.
- Invite editors or viewers using single-use, 24-hour invitation codes.
- Watch live updates and a persistent audit trail across connected sessions.
- Inspect actual request counts, errors, p95 handler latency, and recent request logs.

## Technology

| Layer | Implementation |
| --- | --- |
| UI | React 19, TypeScript, responsive CSS, Lucide icons |
| Web framework | Vinext with Next.js App Router conventions |
| Server | Cloudflare Worker; runtime-neutral REST service |
| Database | Cloudflare D1 / SQLite; Drizzle-generated migrations |
| Authentication | Managed Sites identity; optional verified Cloudflare Access JWTs |
| Authorization | Owner, editor, viewer; database membership check per operation |
| Real time | Server-sent events with persisted event cursor and reconnect |
| Validation | Strict Zod request schemas and bounded JSON parsing |
| Containers | Multi-stage Docker image, persistent volume, Nginx local gateway |
| CI / delivery | GitHub Actions checks, production smoke test, GHCR image delivery |
| Cloud CD | Optional GitHub Actions deployment to a configured Cloudflare account |

## Quick start

Requires Node.js 24 and npm. Commands work from the repository root.

```sh
npm ci
npm run build
node scripts/configure-migrations.mjs
npm run db:migrate:local
npm run dev
```

Open the printed local URL (normally http://127.0.0.1:5173). Click **Sign in with ChatGPT**; the portable development integration uses a loopback-only test identity. Production authentication is handled by the hosting platform and never uses this mock identity.

```sh
npm run check   # strict TypeScript check and behavioral tests
npm run build   # deployable Worker and browser assets
npm start      # local production bundle; no simulated sign-in
```

## Docker

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f app
```

Open http://127.0.0.1:8080. The two containers run the compiled Worker and a local development identity gateway. SQLite data persists in `relay-data`; startup migrations are tracked by Wrangler. `docker compose down` retains data. These containers are a reproducible local environment, **not** a production identity gateway: the port intentionally binds to loopback. Cloud production runs on Workers and D1.

## API example

Run from the signed-in application origin:

```js
const response = await fetch('/api/v1/tasks?workspace=WORKSPACE_ID', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ title: 'Ship the release', priority: 'high' })
});
const task = await response.json();
```

PATCH accepts the complete editable task representation. PATCH and DELETE require `If-Match` containing the current task version. A concurrent update returns 409. See [API documentation](docs/API.md) and [OpenAPI specification](public/openapi.json).

## Engineering lifecycle

1. **Discover:** define team roles, user stories, acceptance criteria, and release scope.
2. **Design:** choose the architecture, database model, authentication boundary, and event protocol.
3. **Implement:** build the responsive UI and shared REST service with validation and authorization.
4. **Verify:** execute behavioral SQL tests, identity-signature tests, type checking, production builds, and browser checks.
5. **Deliver:** commit source, run GitHub Actions, publish the container image, and deploy the managed cloud artifact.
6. **Operate:** inspect request metrics, use the incident and rollback runbook, and maintain additive migrations.

Read the [lifecycle and acceptance report](docs/LIFECYCLE.md), [architecture](docs/ARCHITECTURE.md), [deployment guide](docs/DEPLOYMENT.md), [operations runbook](docs/OPERATIONS.md), and [security model](SECURITY.md).

## Repository map

```text
app/                  Pages, interactive workspace, and API adapter
lib/api.mjs           Validation, authorization, transactions, SSE, monitoring
lib/access.mjs        Standalone Cloudflare Access signature validation
db/schema.ts          Relational model
drizzle/              Versioned SQL migrations and metadata
tests/                Behavioral API and authentication tests
public/openapi.json   Machine-readable API contract
worker/               Production entry point and response headers
infra/                Local container gateway
.github/workflows/    CI, container delivery, and optional cloud deployment
docs/                 Design, lifecycle, deployment, operations, and API guides
```

## Production boundaries

This is a deployed major-project release with production-oriented controls, not a claim of an independently audited or load-certified commercial service. Vinext is a beta dependency supplied by the hosting starter. The current scope has no billing, file uploads, email delivery, API keys, SSO administration, or password storage. Each project displays up to 1,000 tasks; metrics use the latest 2,000 requests in 24 hours. SSE polls D1 every 2.5 seconds per active connection; load-test and budget that read volume before expanding the audience. Automated backup restore drills, alert routing, and the optional personal-account Cloudflare pipeline require operator setup documented in the runbook.

## Contributing

Use feature branches and pull requests. Run `npm run check` and `npm run build`. Schema changes append migrations; never rewrite an applied migration. Keep secrets out of commits, tests, logs, and browser bundles. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE). Vendored hosting integration code retains its own included license notices.

