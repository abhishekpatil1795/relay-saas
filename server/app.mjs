import express from "express";
import helmet from "helmet";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { authRoutes, getApiIdentity } from "./auth.mjs";
import { handleApi } from "./api.mjs";

export function createApp(
  db,
  {
    origin,
    secure = origin.startsWith("https:"),
    trustProxy = false,
    staticFiles = true,
    sendAccessLink = null,
    passwordScreen = null,
  },
) {
  const app = express();
  db.requireVerifiedEmail=Boolean(sendAccessLink);
  app.disable("x-powered-by");
  if (trustProxy) app.set("trust proxy", trustProxy === true ? 1 : trustProxy);
  app.use("/api", (req, res, next) => {
    const id = crypto.randomUUID();
    const start = performance.now();
    res.set("X-Request-Id", id);
    res.on("finish", () => {
      const status = res.statusCode;
      if (status >= 400)
        console.info(
          JSON.stringify({
            event: "http_request",
            request_id: id,
            method: req.method,
            status,
            duration_ms: Math.round(performance.now() - start),
          }),
        );
    });
    next();
  });
  app.use(
    helmet({
      strictTransportSecurity: secure ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": secure ? [] : null,
          "style-src": ["'self'", "'unsafe-inline'"],
        },
      },
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  function sameOrigin(req, res, next) {
    if (req.get("Origin") !== origin)
      return res.status(403).json({ error: "Same-origin request required" });
    if (!req.is("application/json"))
      return res.status(415).json({ error: "Use application/json" });
    next();
  }
  authRoutes(app, db, {
    secure,
    sameOrigin,
    sendAccessLink,
    passwordScreen,
    jsonParser: express.json({ limit: "16kb" }),
  });
  const healthBuckets = new Map();
  app.get(["/health", "/ready", "/api/v1/health"], async (req, res, next) => {
    const minute = Math.floor(Date.now() / 60000);
    if (healthBuckets.minute !== minute) {
      healthBuckets.clear();
      healthBuckets.minute = minute;
    }
    const bucket = healthBuckets.get(req.ip) ?? { minute, count: 0 };
    if (
      ++bucket.count > 120 ||
      (!healthBuckets.has(req.ip) && healthBuckets.size >= 10000)
    )
      return res
        .set("Retry-After", "60")
        .status(429)
        .json({ error: "Too many health checks" });
    healthBuckets.set(req.ip, bucket);
    if (req.path === "/api/v1/health") return next();
    if (req.path === "/health") return res.json({ status: "ok" });
    try {
      await db.prepare("SELECT 1").first();
      res.json({ status: "ok", database: "connected" });
    } catch {
      res.status(503).json({ error: "Database unavailable" });
    }
  });
  app.use("/api/v1", express.json({ limit: "16kb" }), async (req, res) => {
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    const target = new URL(req.originalUrl, origin);
    const options = {
      method: req.method,
      headers: req.headers,
      signal: abort.signal,
    };
    options.headers = new Headers(req.headers);
    options.headers.set("x-request-id", res.get("X-Request-Id"));
    if (!["GET", "HEAD"].includes(req.method) && req.body !== undefined) {
      options.body = JSON.stringify(req.body);
      options.headers.delete("content-length");
    }
    const resolveIdentity = () => getApiIdentity(db, req);
    const identity =
      target.pathname === "/api/v1/health" ? null : await resolveIdentity();
    const upstream = await handleApi(
      new Request(target, options),
      db,
      identity,
      resolveIdentity,
    );
    res.status(upstream.status);
    for (const [key, value] of upstream.headers) res.set(key, value);
    if (upstream.headers.get("content-type")?.startsWith("text/event-stream"))
      res.flushHeaders();
    if (!upstream.body) return res.end();
    try {
      await pipeline(Readable.fromWeb(upstream.body), res);
    } catch (error) {
      if (!abort.signal.aborted) throw error;
    }
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Endpoint not found" }),
  );
  if (staticFiles) {
    const dist = path.resolve("dist");
    app.use(
      "/assets",
      express.static(path.join(dist, "assets"), {
        immutable: true,
        maxAge: "1y",
      }),
    );
    app.use(express.static(dist, { index: false }));
    app.get(["/", "/docs"], (req, res) =>
      res
        .set("Cache-Control", "no-cache")
        .sendFile(path.join(dist, "index.html")),
    );
  }
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status =
      error.type === "entity.too.large"
        ? 413
        : error.type === "entity.parse.failed"
          ? 400
          : 500;
    if (status === 500)
      console.error(
        JSON.stringify({
          event: "server_request_error",
          request_id: res.get("X-Request-Id"),
          code: error.code ?? "UNKNOWN",
        }),
      );
    res
      .status(status)
      .json({
        error:
          status === 413
            ? "Request body exceeds 16 KB"
            : status === 400
              ? "Invalid JSON"
              : "Unexpected server error",
      });
  });
  return app;
}
