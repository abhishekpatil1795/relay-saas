# Deployment

The [public Relay deployment](https://relay-saas-h86y.onrender.com/) runs on Render Free with Neon PostgreSQL. On December 9, 2026, the homepage, API documentation, and database health endpoint returned HTTP 200. The OpenAPI endpoint reported version 2.1.0. [Render deploy](https://dashboard.render.com/web/srv-dcco7i8n74is7386ibc0/deploys/dep-dcco7ion74is7386icb0) · [GitHub checks](https://github.com/abhishekpatil1795/relay-saas/actions/runs/48349609856)

## Provision the free services

1. Open [Neon](https://console.neon.tech/) and choose the Free plan. Create a project named `relay`, ideally in Singapore if offered, and copy its pooled connection string from **Connect**. Keep TLS enabled with Neon's supplied connection parameters. In PostgreSQL terms this is the application's database owner, used to apply schema migrations at startup.
2. Open [Render](https://dashboard.render.com/), choose **New → Blueprint**, connect `abhishekpatil1795/relay-saas`, and select `main`. Use the included `render.yaml`. It configures a single Docker web service with `plan: free`.
3. Enter the Neon connection string for `DATABASE_URL` directly in the Render dashboard. Keep it out of source control, screenshots, and chat. Confirm the resource summary includes only the Free web service.
4. Wait for the deploy status to become **Live**. Copy the exact assigned HTTPS URL from the service overview. Render provides `RENDER_EXTERNAL_URL` automatically. If using a custom domain, set `APP_ORIGIN` to its canonical HTTPS origin.

## Verify the deployed release

On hosts other than Render, set `APP_ORIGIN` to the canonical public origin and `TRUST_PROXY_HOPS` to the verified number of forwarding hops. Leave the hop count at zero for direct deployments. The edge must replace untrusted forwarding headers. The [local demo](../README.md#run-locally) is the runnable release option.

For immediate live notifications, set `EVENT_DATABASE_URL` to a direct PostgreSQL connection string. A transaction-pooled connection cannot hold a persistent `LISTEN` session. Relay can also run using the timed fallback without that variable.

To enable email verification and password recovery on Render Free, configure `RESEND_API_KEY` and `MAIL_FROM` with a verified sender. Render Free blocks the common SMTP ports. On another host with SMTP access, set `SMTP_URL` instead of the Resend key. Enabling either transport requires existing accounts to confirm their email before using the app again. The local demo accepts email identifiers without sending mail.

Set `PASSWORD_BREACH_SCREEN=true` to reject known compromised passwords during signup and reset. The service sends only the first five characters of the password hash to the Pwned Passwords range API. An unavailable lookup blocks password changes and leaves normal sign-in available.

To forward new events from one workspace to Discord, set `DISCORD_WORKSPACE_ID` and `DISCORD_WEBHOOK_URL`. Choose a channel whose membership is allowed to see task titles and activity. The first pass starts at the current end of the feed and avoids backfilling history. Delivery retries after failures and can occasionally deliver a duplicate. Store the webhook and SMTP credentials as private runtime environment variables.

- Open the Render URL in a normal external browser. The landing page and API docs are public, and workspace data requires an app account.
- Open `/api/v1/health` and confirm PostgreSQL reports connected.
- Register a temporary test user, create a project, add a task, refresh, and verify it persists.
- Open a second window with the same account, then edit the task and check that the second window updates.
- In the project’s Monitoring screen, verify successful requests are listed.
- Confirm the GitHub check and the deployed commit match.

The [Render free-service limits](https://render.com/docs/free) include idle spin-down. Neon can also suspend idle compute. A first request after a quiet period can therefore take longer. Keep the service and database on the Free plans for this project.
