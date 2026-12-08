# REST API

The interactive reference is `/docs`; the complete machine-readable contract is [`../public/openapi.json`](../public/openapi.json). Base URL is the deployed Site origin plus `/api/v1`.

All product endpoints require a validated hosting session. The application does not issue bearer API keys. Use browser same-origin requests; do not copy session cookies into repositories or scripts. Local tests inject a trusted identity directly into the runtime-neutral service.

Workspace-scoped routes require `workspace=UUID`. GET `/tasks` accepts `limit` (1–100, default 50) and `offset` (default 0). GET `/state` returns up to 1,000 tasks, 50 recent events, and current members.

POST `/tasks` fields: required `title` (1–160); optional `description` (up to 4,000), `status` (`backlog`, `progress`, `review`, `done`), `priority` (`low`, `medium`, `high`), `label` (up to 32), and `due_date` (real YYYY-MM-DD date or null). Defaults are documented in OpenAPI. PATCH uses the same complete representation; omitted optional fields reset to defaults. Both PATCH and DELETE require a positive integer `If-Match` version header.

Write requests require JSON, the matching Origin header, and bodies no larger than 16 KB. A user can perform at most 60 mutations per minute. Errors are JSON `{ "error": "message" }`. A forbidden cross-tenant resource returns 404 to avoid disclosing its existence. Validation failures return 400; conflicts 409; missing versions 428.

SSE `/events` sends `event: update`, a monotonically increasing event `id`, and a JSON event message. Reconnect with Last-Event-ID or the optional `after` query. Treat messages as invalidation signals and refetch `/state`. No WebSocket server or message broker is implied.
