# Relay

Relay helps small teams resume work after a handoff. Each member sees changes since their last review and can focus on assigned or overdue work. See the [problem and alternatives](docs/UNDERSTAND.md).

[![CI](https://github.com/abhishekpatil1795/relay-saas/actions/workflows/ci.yml/badge.svg)](https://github.com/abhishekpatil1795/relay-saas/actions/workflows/ci.yml)

[Open the live demo](https://relay-saas-h86y.onrender.com/) · [API docs](https://relay-saas-h86y.onrender.com/docs) · [Download the v2.1.0 source](https://github.com/abhishekpatil1795/relay-saas/archive/refs/tags/v2.1.0.zip)

The Render Free service may take about a minute to wake up after idle time.

## Run locally

For a persistent local demo with Node.js 24:

```sh
npm ci
npm run build
npm run demo
```

Open [http://localhost:3400](http://localhost:3400). The demo stores data in the local `.relay-demo/` directory.

To run the PostgreSQL and application containers:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000), create an account, and create a project. Select “Include six editable starter tasks” to explore the board immediately. Compose starts PostgreSQL and keeps its data in the `relay-db` volume.

To run without Docker, use Node.js 24 and PostgreSQL. Copy `.env.example` to `.env` and set `DATABASE_URL`, then run:

```sh
npm ci
npm test
npm run build
npm run server
```

For frontend development with Vite, set `APP_ORIGIN=http://localhost:5173` in `.env`. Run `npm run server` and `npm run dev` in separate terminals and open that same origin.

## Deploy on Render Free with Neon Free

Create a PostgreSQL project on Neon’s Free plan. In Render, deploy this repository as a Blueprint and set `DATABASE_URL` to Neon’s pooled TLS connection string. `render.yaml` selects the Free Docker service, Singapore region, health checks, and deployment after GitHub checks pass. Render assigns the public URL. The [deployment guide](docs/DEPLOYMENT.md) covers setup and verification.

## How it works

| Area | Implementation |
| --- | --- |
| User accounts | Email/password, scrypt hashes, expiring server-side sessions |
| Workspace access | Owner, editor, and viewer permissions checked at the API |
| Live collaboration | Server-Sent Events from a durable, ordered audit stream |
| Concurrent task updates | Version checks with `If-Match`; atomic update and audit transactions |
| Monitoring | Readiness endpoint, request counts, server errors, p95 handler latency |
| Delivery | GitHub Actions with PostgreSQL integration tests, production smoke checks, Docker image delivery, and Render deployment |

Read the [engineering lifecycle](docs/LIFECYCLE.md), [operations guide](docs/OPERATIONS.md), [engineering evidence](docs/ENGINEERING-EVIDENCE.md), and [OpenAPI contract](public/openapi.json). API documentation is served at `/docs`.
See [script access](docs/SCRIPTING.md) for workspace-scoped bearer tokens.

## Scope

This release supports a small-team demo on the free tiers. Render Free can sleep between visits, and Neon Free has compute and storage limits. Verification and password recovery require a configured mail sender. The local demo uses unverified email identifiers.

MIT licensed. See [LICENSE](LICENSE).
