import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

const derive = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const day = 86400000;
const credentials = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();
const registration = credentials.extend({
  name: z.string().trim().min(2).max(60),
  password: z.string().min(12).max(128),
});
const dummy = "0".repeat(32) + ":" + "0".repeat(128);
const cookieName = "relay_session";
const query = (db, sql, ...values) => db.prepare(sql).bind(...values);

async function derivePassword(password, salt) {
  return derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 48 * 1024 * 1024,
  });
}

function sessionCookie(value, age, secure) {
  return (
    cookieName +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    age +
    (secure ? "; Secure" : "")
  );
}

function sessionToken(request) {
  const value = (request.headers.cookie ?? "")
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookieName + "="))
    ?.split("=")[1];
  return /^[a-f0-9]{64}$/.test(value ?? "") ? value : null;
}

export async function getIdentity(db, request) {
  const token = sessionToken(request);
  if (!token) return null;
  return query(
    db,
    "SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
    digest(token),
    Date.now(),
  ).first();
}

export function authRoutes(app, db, { secure, sameOrigin, jsonParser }) {
  const error = (response, status, message) =>
    response.status(status).json({ error: message });
  app.get("/api/auth/session", async (req, res) =>
    res.json({ user: await getIdentity(db, req) }),
  );
  app.get("/api/auth/sessions", async (req, res) => {
    const user = await getIdentity(db, req);
    if (!user) return error(res, 401, "Sign in to continue");
    const current = digest(sessionToken(req));
    const rows = (
      await query(
        db,
        "SELECT token_hash,expires_at FROM sessions WHERE user_id=? AND expires_at>? ORDER BY expires_at DESC",
        user.id,
        Date.now(),
      ).all()
    ).results;
    res.json({
      sessions: rows.map((row) => ({
        current: row.token_hash === current,
        expires_at: row.expires_at,
      })),
    });
  });
  app.post("/api/auth/sessions/revoke-others", sameOrigin, async (req, res) => {
    const user = await getIdentity(db, req);
    if (!user) return error(res, 401, "Sign in to continue");
    await query(
      db,
      "DELETE FROM sessions WHERE user_id=? AND token_hash<>?",
      user.id,
      digest(sessionToken(req)),
    ).run();
    res.json({ ok: true });
  });

  app.post(
    ["/api/auth/register", "/api/auth/login", "/api/auth/logout"],
    sameOrigin,
    jsonParser,
    async (req, res) => {
      const action = req.path.split("/").at(-1),
        now = Date.now();
      if (action === "logout") {
        const token = sessionToken(req);
        if (token)
          await query(
            db,
            "DELETE FROM sessions WHERE token_hash=?",
            digest(token),
          ).run();
        return res
          .set("Set-Cookie", sessionCookie("", 0, secure))
          .json({ ok: true });
      }
      const parsed = (
        action === "register" ? registration : credentials
      ).safeParse(req.body);
      if (!parsed.success)
        return error(
          res,
          400,
          action === "register"
            ? "Enter your name, a valid email, and a password of at least 12 characters."
            : "Enter a valid email and password.",
        );
      const { email, password, name } = parsed.data;
      const window = Math.floor(now / (15 * 60000));
      const limits = await db.batch(
        [
          ["address", req.ip],
          ["address-email", req.ip + "\0" + email],
        ].map(([key, value]) =>
          query(
            db,
            "INSERT INTO rate_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count",
            "auth:" + key + ":" + digest(value) + ":" + window,
            now + 30 * 60000,
          ),
        ),
      );
      if (limits[0].results[0].count > 35 || limits[1].results[0].count > 12)
        return res
          .set("Retry-After", "900")
          .status(429)
          .json({
            error: "Too many sign-in attempts. Try again in 15 minutes.",
          });
      let user;
      if (action === "register") {
        const salt = randomBytes(16).toString("hex");
        const hash = (await derivePassword(password, salt)).toString("hex");
        user = await query(
          db,
          "INSERT INTO users (id,name,email,password_hash) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id,name,email",
          crypto.randomUUID(),
          name,
          email,
          salt + ":" + hash,
        ).first();
        if (!user)
          return error(
            res,
            409,
            "An account already uses this email. Try signing in.",
          );
      } else {
        const row = await query(
          db,
          "SELECT id,name,email,password_hash FROM users WHERE email=?",
          email,
        ).first();
        const [salt, hash] = (row?.password_hash ?? dummy).split(":");
        const match = timingSafeEqual(
          await derivePassword(password, salt),
          Buffer.from(hash, "hex"),
        );
        if (!row || !match)
          return error(res, 401, "Email or password is incorrect.");
        user = { id: row.id, name: row.name, email: row.email };
      }
      const token = randomBytes(32).toString("hex");
      const previous = sessionToken(req);
      await db.batch([
        query(
          db,
          "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",
          digest(token),
          user.id,
          now + 7 * day,
        ),
        query(
          db,
          "DELETE FROM sessions WHERE token_hash=? OR token_hash IN (SELECT token_hash FROM sessions WHERE expires_at<? LIMIT 100)",
          previous ? digest(previous) : "",
          now,
        ),
        query(
          db,
          "DELETE FROM rate_limits WHERE key IN (SELECT key FROM rate_limits WHERE expires_at<? LIMIT 100)",
          now,
        ),
      ]);
      return res
        .set("Set-Cookie", sessionCookie(token, 7 * 86400, secure))
        .status(action === "register" ? 201 : 200)
        .json({ user });
    },
  );
}
