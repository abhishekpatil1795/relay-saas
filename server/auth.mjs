import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { emailAccessRoutes } from './email-access.mjs';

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
    "SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND (NOT ? OR u.email_verified_at IS NOT NULL)",
    digest(token),
    Date.now(),
    Boolean(db.requireVerifiedEmail),
  ).first();
}

export async function getApiIdentity(db,request){
  if(!request.headers.authorization)return getIdentity(db,request);
  const token=/^Bearer (relay_[a-f0-9]{64})$/.exec(request.headers.authorization)?.[1];
  if(!token)return null;
  return query(db,'SELECT u.id,u.name,u.email,k.workspace_id AS token_workspace FROM api_tokens k JOIN users u ON u.id=k.user_id WHERE k.token_hash=? AND k.expires_at>? AND (NOT ? OR u.email_verified_at IS NOT NULL)',digest(token),Date.now(),Boolean(db.requireVerifiedEmail)).first();
}

export function authRoutes(app, db, { secure, sameOrigin, jsonParser, sendAccessLink, passwordScreen }) {
  const clearSession=res=>res.set('Set-Cookie',sessionCookie('',0,secure));
  async function checkPassword(res,password){
    if(!passwordScreen)return true;
    try{
      if(!await passwordScreen(password))return true;
      res.status(400).json({error:'Choose a different password. This one appears in a known breach.'});
    }catch{
      res.status(503).json({error:'Password screening is temporarily unavailable. Try again later.'});
    }
    return false;
  }
  const queueLink=emailAccessRoutes(app,db,{send:sendAccessLink,sameOrigin,jsonParser,clearSession,checkPassword,async hashPassword(password){
    const salt=randomBytes(16).toString('hex');
    return salt+':'+(await derivePassword(password,salt)).toString('hex');
  }});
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
  app.post('/api/auth/delete-account',sameOrigin,jsonParser,async(req,res)=>{
    const user=await getIdentity(db,req);
    if(!user)return error(res,401,'Sign in to continue');
    const parsed=z.object({password:z.string().min(1).max(128)}).strict().safeParse(req.body);
    if(!parsed.success)return error(res,400,'Enter your password.');
    const now=Date.now();
    const key='delete-account:'+user.id+':'+Math.floor(now/900000);
    const attempts=await query(db,'INSERT INTO rate_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count',key,now+1800000).first();
    if(attempts.count>5)return error(res,429,'Try again later.');
    const row=await query(db,'SELECT password_hash FROM users WHERE id=?',user.id).first();
    if(!row)return error(res,401,'Sign in to continue');
    const [salt,hash]=row.password_hash.split(':');
    if(!timingSafeEqual(await derivePassword(parsed.data.password,salt),Buffer.from(hash,'hex')))return error(res,401,'The password is incorrect.');
    const deleted=await db.transaction(async tx=>{
      const current=await query(tx,'SELECT password_hash FROM users WHERE id=? FOR UPDATE',user.id).first();
      if(current?.password_hash!==row.password_hash)return false;
      const owner=await query(tx,"SELECT workspace_id FROM members WHERE user_id=? AND role='owner' LIMIT 1",user.id).first();
      if(owner)return false;
      await query(tx,'DELETE FROM invites WHERE recipient_email=?',user.email).run();
      await query(tx,'UPDATE tasks SET assignee_id=NULL,version=version+1,updated_at=? WHERE assignee_id=?',now,user.id).run();
      await query(tx,'DELETE FROM users WHERE id=?',user.id).run();
      return true;
    });
    if(!deleted)return error(res,409,'Transfer or delete every workspace you own before deleting your account, then try again.');
    return clearSession(res).json({ok:true});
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
      let user, verifiedHash;
      if (action === "register") {
        if(!await checkPassword(res,password))return;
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
        if(sendAccessLink){
          queueLink(user);
          return res.status(202).json({message:'Check your inbox to finish signing up. If you have an account, sign in or request a password reset.'});
        }
        if (!user)
          return error(
            res,
            409,
            "An account already uses this email. Try signing in.",
          );
      } else {
        const row = await query(
          db,
          "SELECT id,name,email,password_hash,email_verified_at FROM users WHERE email=?",
          email,
        ).first();
        const [salt, hash] = (row?.password_hash ?? dummy).split(":");
        const match = timingSafeEqual(
          await derivePassword(password, salt),
          Buffer.from(hash, "hex"),
        );
        if (!row || !match)
          return error(res, 401, "Email or password is incorrect.");
        if(sendAccessLink&&!row.email_verified_at)
          return error(res,403,'Confirm your email first. Request an email access link to set your password.');
        verifiedHash=row.password_hash;
        user = { id: row.id, name: row.name, email: row.email };
      }
      const token = randomBytes(32).toString("hex");
      const previous = sessionToken(req);
      const statements=[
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
      ];
      const issued=await db.transaction(async tx=>{
        if(verifiedHash){
          const current=await query(tx,'SELECT password_hash FROM users WHERE id=? FOR UPDATE',user.id).first();
          if(current?.password_hash!==verifiedHash)return false;
        }
        for(const statement of statements)await tx.execute(statement);
        return true;
      });
      if(!issued)return error(res,401,'Email or password is incorrect.');
      return res
        .set("Set-Cookie", sessionCookie(token, 7 * 86400, secure))
        .status(action === "register" ? 201 : 200)
        .json({ user });
    },
  );
}
