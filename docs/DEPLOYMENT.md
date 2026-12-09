# Deployment

## Provision the free services

1. Open [Neon](https://console.neon.tech/) and choose the Free plan. Create a project named `relay`, ideally in Singapore if offered, and copy its pooled connection string from **Connect**. Keep TLS enabled with Neon's supplied connection parameters. In PostgreSQL terms this is the application's database owner, used to apply schema migrations at startup.
2. Open [Render](https://dashboard.render.com/), choose **New → Blueprint**, connect `abhishekpatil1795/relay-saas`, and select `main`. Use the included `render.yaml`. It configures a single Docker web service with `plan: free`.
3. Enter the Neon connection string for `DATABASE_URL` directly in the Render dashboard. Keep it out of source control, screenshots, and chat. Confirm the resource summary includes only the Free web service.
4. Wait for the deploy status to become **Live**. Copy the exact assigned HTTPS URL from the service overview. Render provides `RENDER_EXTERNAL_URL` automatically. If using a custom domain, set `APP_ORIGIN` to its canonical HTTPS origin.

## Verify the deployed release

On hosts other than Render, set `APP_ORIGIN` to the canonical public origin and `TRUST_PROXY_HOPS` to the verified number of forwarding hops. Leave the hop count at zero for direct deployments. The edge must replace untrusted forwarding headers. The [local demo](../README.md#run-locally) is the runnable release option.

For immediate live notifications, set `EVENT_DATABASE_URL` to a direct PostgreSQL connection string. A transaction-pooled connection cannot hold a persistent `LISTEN` session. Relay can also run using the timed fallback without that variable.

- Open the Render URL in a normal external browser. The landing page and API docs are public, and workspace data requires an app account.
- Open `/api/v1/health` and confirm PostgreSQL reports connected.
- Register a temporary test user, create a project, add a task, refresh, and verify it persists.
- Open a second window with the same account, then edit the task and check that the second window updates.
- In the project’s Monitoring screen, verify successful requests are listed.
- Confirm the GitHub check and the deployed commit match.

The [Render free-service limits](https://render.com/docs/free) include idle spin-down. Neon can also suspend idle compute. A first request after a quiet period can therefore take longer. Keep the service and database on the Free plans for this project.
