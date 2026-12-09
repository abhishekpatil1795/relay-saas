import { createApp } from "./app.mjs";
import { database, migrate, openPool } from "./db.mjs";
import { listenForEvents } from "./event-listener.mjs";
import { createMailer } from "./email-access.mjs";
import { createDiscordDelivery } from "./discord.mjs";
import { isBreached } from "./password-screen.mjs";

const port = Number(process.env.PORT ?? 3000);
const origin = new URL(
  process.env.APP_ORIGIN ??
    process.env.RENDER_EXTERNAL_URL ??
    "http://localhost:" + port,
).origin;
const proxyHops = Number(
  process.env.TRUST_PROXY_HOPS ?? (process.env.RENDER === "true" ? 1 : 0),
);
if (!Number.isInteger(proxyHops) || proxyHops < 0)
  throw new Error("TRUST_PROXY_HOPS must be a nonnegative integer");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const pool = openPool(process.env.DATABASE_URL);
pool.on("error", (error) =>
  console.error(
    JSON.stringify({
      event: "postgres_pool_error",
      code: error.code ?? "UNKNOWN",
    }),
  ),
);
await migrate(pool);
const db = database(pool);
const listener = process.env.EVENT_DATABASE_URL
  ? listenForEvents(process.env.EVENT_DATABASE_URL)
  : null;
if (listener) db.subscribe = listener.subscribe;
const sendAccessLink=createMailer({smtpUrl:process.env.SMTP_URL,resendKey:process.env.RESEND_API_KEY,from:process.env.MAIL_FROM,origin});
const passwordScreen=process.env.PASSWORD_BREACH_SCREEN==='true'?isBreached:null;
const deliverDiscord=createDiscordDelivery(db,{workspace:process.env.DISCORD_WORKSPACE_ID,url:process.env.DISCORD_WEBHOOK_URL});
const discordTimer=deliverDiscord?setInterval(()=>void deliverDiscord(),15000):null;
discordTimer?.unref();
const server = createApp(db, { origin, trustProxy: proxyHops, sendAccessLink, passwordScreen }).listen(
  port,
  "0.0.0.0",
  () => console.info("Relay listening on port " + port),
);
async function cleanup() {
  const now = Date.now();
  const sql = [
    [
      "DELETE FROM metrics WHERE id IN (SELECT id FROM metrics WHERE created_at<$1 LIMIT 5000)",
      now - 7 * 86400000,
    ],
    [
      "DELETE FROM rate_limits WHERE key IN (SELECT key FROM rate_limits WHERE expires_at<$1 LIMIT 5000)",
      now,
    ],
    [
      "DELETE FROM invites WHERE token_hash IN (SELECT token_hash FROM invites WHERE expires_at<$1 LIMIT 5000)",
      now,
    ],
    [
      "DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at<$1 LIMIT 5000)",
      now,
    ],
    ["DELETE FROM email_access_tokens WHERE token_hash IN (SELECT token_hash FROM email_access_tokens WHERE expires_at<$1 LIMIT 5000)",now],
    ["DELETE FROM api_tokens WHERE id IN (SELECT id FROM api_tokens WHERE expires_at<$1 LIMIT 5000)",now],
  ];
  try {
    for (const [query, threshold] of sql) await pool.query(query, [threshold]);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "retention_cleanup_failed",
        code: error.code ?? "UNKNOWN",
      }),
    );
  }
}
const retention = setInterval(() => void cleanup(), 15 * 60000);
retention.unref();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    clearInterval(retention);
  clearInterval(discordTimer);
    listener?.close();
    server.close(() => void pool.end());
    setTimeout(() => server.closeAllConnections(), 8000).unref();
  });
