import { z } from "zod";
import { randomBytes } from "node:crypto";
const taskFields = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().max(4000),
    status: z.enum(["backlog", "progress", "review", "done"]),
    priority: z.enum(["low", "medium", "high"]),
    label: z.string().trim().max(32),
    due_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (v) =>
          !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
      )
      .nullable(),
    assignee_id: z.string().uuid().nullable(),
  checklist: z.array(z.object({text:z.string().trim().min(1).max(160),done:z.boolean()}).strict()).max(20),
  })
  .strict();
export const taskSchema = taskFields.partial().required({ title: true });
const taskPatch = taskFields
  .partial()
  .refine((data) => Object.keys(data).length > 0);
const taskDefaults = {
  description: "",
  status: "backlog",
  priority: "medium",
  label: "General",
  due_date: null,
  assignee_id: null,
  checklist: [],
};
const workspaceSchema = z
  .object({
    name: z.string().trim().min(2).max(70),
    starter: z.boolean().default(false),
  })
  .strict();
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new ApiError(status, message);
};
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
const hash = async (value) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
const event = (db, w, u, message, now, taskId = null) =>
  stmt(db, "SELECT relay_record_event(?,?,?,?,?)", w, u.name, message, now, taskId);
async function body(req, schema) {
  if (!req.headers.get("content-type")?.includes("application/json"))
    fail(415, "Use application/json");
  const reader = req.body?.getReader();
  let chunks = "",
    bytes = 0;
  const decoder = new TextDecoder();
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16384) {
        await reader.cancel();
        fail(413, "Request body exceeds 16 KB");
      }
      chunks += decoder.decode(value, { stream: true });
    }
  try {
    return schema.parse(JSON.parse(chunks + decoder.decode()));
  } catch {
    fail(400, "Invalid request fields");
  }
}
async function member(db, w, u, write = false) {
  const m = await stmt(
    db,
    "SELECT role,handoff_seen FROM members WHERE workspace_id=? AND user_id=?",
    w,
    u.id,
  ).first();
  if (!m) fail(404, "Workspace not found");
  if (write && m.role === "viewer") fail(403, "Editor access required");
  return m;
}
export async function handleApi(req, db, user, resolveIdentity) {
  const start = Date.now(),
    url = new URL(req.url),
    path = url.pathname
      .replace(/^\/api\/v1\/?/, "")
      .split("/")
      .filter(Boolean),
    w = url.searchParams.get("workspace");
  let status = 200,
    allowedWorkspace = null;
  const respond = (data, code = 200) => {
    status = code;
    return json(data, code);
  };
  try {
    if (path.length === 1 && path[0] === "health" && req.method === "GET") {
      await db.prepare("SELECT 1").first();
      return respond({ status: "ok", database: "connected" });
    }
    if (!user) fail(401, "Sign in to continue");
    if(user.token_workspace&&(user.token_workspace!==w||!['tasks','export'].includes(path[0])))fail(403,'Token is not permitted for this resource');
    const write = !["GET", "HEAD"].includes(req.method);
    if (write) {
      if (!user.token_workspace && req.headers.get("origin") !== url.origin)
        fail(403, "Same-origin request required");
      const key = user.id + ":" + Math.floor(start / 60000);
      const limit = await stmt(
        db,
        "INSERT INTO rate_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count",
        key,
        start + 120000,
      ).first();
      if (limit.count > 60)
        fail(429, "Too many changes. Try again in a minute.");
    }
    if (path[0] === "workspaces" && path.length === 1) {
      if (req.method === "GET")
        return respond({
          workspaces: (
            await stmt(
              db,
              "SELECT w.*,m.role FROM workspaces w JOIN members m ON w.id=m.workspace_id WHERE m.user_id=? ORDER BY w.created_at",
              user.id,
            ).all()
          ).results,
        });
      if (req.method === "POST") {
        const data = await body(req, workspaceSchema),
          id = crypto.randomUUID();
        const queries = [
          stmt(
            db,
            "INSERT INTO workspaces (id,name,created_at) VALUES (?,?,?)",
            id,
            data.name,
            start,
          ),
          stmt(
            db,
            "INSERT INTO members (workspace_id,user_id,role) VALUES (?,?,'owner')",
            id,
            user.id,
          ),
          event(db, id, user, "created the workspace", start),
        ];
        if (data.starter) {
          for (const [title, s, p, l] of [
            ["Map the customer journey", "backlog", "medium", "Research"],
            ["Build the onboarding flow", "progress", "high", "Product"],
            ["Review the design system", "review", "medium", "Design"],
            ["Define the launch checklist", "backlog", "high", "Launch"],
            ["Set up the team workspace", "done", "low", "Operations"],
            ["Write the first release notes", "progress", "low", "Content"],
          ])
            queries.push(
              stmt(
                db,
                "INSERT INTO tasks (id,workspace_id,title,description,status,priority,label,due_date,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,NULL,1,?,?)",
                crypto.randomUUID(),
                id,
                title,
                "Starter task — edit or remove this example.",
                s,
                p,
                l,
                start,
                start,
              ),
            );
        }
        await db.transaction(async (tx) => {
          await stmt(
            tx,
            "SELECT id FROM users WHERE id=? FOR UPDATE",
            user.id,
          ).first();
          const count = await stmt(
            tx,
            "SELECT COUNT(*) AS n FROM members WHERE user_id=? AND role='owner'",
            user.id,
          ).first();
          if (count.n >= 20) fail(409, "Workspace limit reached (20)");
          for (const statement of queries) await tx.execute(statement);
        });
        return respond({ id, name: data.name, role: "owner" }, 201);
      }
    }
    if (path[0] === "join" && req.method === "POST") {
      const { token } = await body(
          req,
          z.object({ token: z.string().min(32).max(128) }).strict(),
        ),
        digest = await hash(token);
      const invite = await stmt(
        db,
        "SELECT * FROM invites WHERE token_hash=? AND expires_at>? AND recipient_email=?",
        digest,
        start,
        user.email,
      ).first();
      if (!invite) fail(404, "Invitation unavailable for this account");
      const existing = await stmt(
        db,
        "SELECT role FROM members WHERE workspace_id=? AND user_id=?",
        invite.workspace_id,
        user.id,
      ).first();
      if (existing) return respond({ id: invite.workspace_id });
      const result = await db.batch([
        stmt(
          db,
          "DELETE FROM invites WHERE token_hash=? AND expires_at>?",
          digest,
          start,
        ),
        {
          ifChanged: 0,
          statement: stmt(
            db,
            "INSERT INTO members (workspace_id,user_id,role) VALUES (?,?,?) ON CONFLICT DO NOTHING",
            invite.workspace_id,
            user.id,
            invite.role,
          ),
        },
        {
          ifChanged: 1,
          statement: event(
            db,
            invite.workspace_id,
            user,
            "joined the workspace",
            start,
          ),
        },
      ]);
      if (!result[0].meta.changes) fail(409, "Invitation already used");
      return respond({ id: invite.workspace_id });
    }
    if (!w) fail(400, "workspace query parameter required");
    const membership = await member(
      db,
      w,
      user,
      write && !["handoff","leave"].includes(path[0]),
    );
    allowedWorkspace = w;
    if(path[0]==='leave'&&path.length===1&&req.method==='POST'){
      await db.transaction(async tx=>{
        await stmt(tx,'SELECT id FROM workspaces WHERE id=? FOR UPDATE',w).first();
        if((await member(tx,w,user)).role==='owner')fail(409,'Transfer ownership before leaving');
        await stmt(tx,'DELETE FROM members WHERE workspace_id=? AND user_id=?',w,user.id).run();
        await stmt(tx,'UPDATE tasks SET assignee_id=NULL,version=version+1,updated_at=? WHERE workspace_id=? AND assignee_id=?',start,w,user.id).run();
        await event(tx,w,user,'left the workspace',start).run();
      });
      return respond({ok:true});
    }
    if(path[0]==='ownership'&&path.length===1&&req.method==='POST'){
      if(membership.role!=='owner')fail(403,'Owner access required');
      const {user_id}=await body(req,z.object({user_id:z.string().uuid()}).strict());
      if(user_id===user.id)fail(400,'Select another workspace member');
      await db.transaction(async tx=>{
        await stmt(tx,'SELECT id FROM users WHERE id=? FOR UPDATE',user_id).first();
        await stmt(tx,'SELECT id FROM workspaces WHERE id=? FOR UPDATE',w).first();
        if((await member(tx,w,user)).role!=='owner')fail(403,'Owner access required');
        await member(tx,w,{id:user_id});
        const count=await stmt(tx,"SELECT COUNT(*) AS n FROM members WHERE user_id=? AND role='owner'",user_id).first();
        if(count.n>=20)fail(409,'New owner already owns 20 workspaces');
        await stmt(tx,"UPDATE members SET role='editor' WHERE workspace_id=? AND user_id=?",w,user.id).run();
        await stmt(tx,"UPDATE members SET role='owner' WHERE workspace_id=? AND user_id=?",w,user_id).run();
        await event(tx,w,user,'transferred workspace ownership',start).run();
      });
      return respond({ok:true});
    }
    if(path[0]==='workspaces'&&path.length===2&&path[1]===w&&req.method==='DELETE'){
      if(membership.role!=='owner')fail(403,'Owner access required');
      await db.transaction(async tx=>{
        await stmt(tx,'SELECT id FROM workspaces WHERE id=? FOR UPDATE',w).first();
        if((await member(tx,w,user)).role!=='owner')fail(403,'Owner access required');
        await stmt(tx,'DELETE FROM workspaces WHERE id=?',w).run();
      });
      allowedWorkspace=null;
      return respond({ok:true});
    }
    if(path[0]==='tokens'&&path.length===1){
      if(req.method==='GET'){
        const tokens=(await stmt(db,'SELECT id,label,expires_at FROM api_tokens WHERE workspace_id=? AND user_id=? AND expires_at>? ORDER BY expires_at DESC',w,user.id,start).all()).results;
        return respond({tokens});
      }
      if(req.method==='POST'){
        const {label}=await body(req,z.object({label:z.string().trim().min(1).max(60)}).strict());
        const id=crypto.randomUUID();
        const token='relay_'+randomBytes(32).toString('hex');
        const expires_at=start+30*86400000;
        const digest=await hash(token);
        await db.transaction(async tx=>{
          await stmt(tx,'SELECT user_id FROM members WHERE workspace_id=? AND user_id=? FOR UPDATE',w,user.id).first();
          const count=await stmt(tx,'SELECT COUNT(*) AS n FROM api_tokens WHERE workspace_id=? AND user_id=? AND expires_at>?',w,user.id,start).first();
          if(count.n>=10)fail(409,'Token limit reached (10)');
          await stmt(tx,'INSERT INTO api_tokens (id,token_hash,workspace_id,user_id,label,expires_at) VALUES (?,?,?,?,?,?)',id,digest,w,user.id,label,expires_at).run();
        });
        return respond({id,token,expires_at},201);
      }
    }
    if(path[0]==='tokens'&&path.length===2&&req.method==='DELETE'){
      await stmt(db,'DELETE FROM api_tokens WHERE id=? AND workspace_id=? AND user_id=?',path[1],w,user.id).run();
      return respond({ok:true});
    }
    if (path[0] === "handoff" && path.length === 1) {
      if (req.method === "GET") {
        const rows = (
          await stmt(
            db,
            "SELECT id,actor,message,created_at FROM events WHERE workspace_id=? AND id>? ORDER BY id LIMIT 51",
            w,
            membership.handoff_seen,
          ).all()
        ).results;
        const events = rows.slice(0, 50);
        return respond({
          events,
          through: events.at(-1)?.id ?? membership.handoff_seen,
          has_more: rows.length > 50,
        });
      }
      if (req.method === "POST") {
        const { through } = await body(
          req,
          z
            .object({
              through: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            })
            .strict(),
        );
        if (
          !(await stmt(
            db,
            "SELECT id FROM events WHERE workspace_id=? AND id=?",
            w,
            through,
          ).first())
        )
          fail(400, "Invalid handoff checkpoint");
        await stmt(
          db,
          "UPDATE members SET handoff_seen=GREATEST(handoff_seen,?) WHERE workspace_id=? AND user_id=?",
          through,
          w,
          user.id,
        ).run();
        return respond({ ok: true });
      }
    }
    if (path[0] === "state" && req.method === "GET") {
      const results = await db.batch([
        stmt(db, "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"),
        stmt(
          db,
          "SELECT * FROM tasks WHERE workspace_id=? ORDER BY sort_position,created_at,id LIMIT 1000",
          w,
        ),
        stmt(
          db,
          "SELECT * FROM events WHERE workspace_id=? ORDER BY id DESC LIMIT 50",
          w,
        ),
        stmt(
          db,
          "SELECT u.id,u.name,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=?",
          w,
        ),
      ]);
      return respond({
        tasks: results[1].results,
        events: results[2].results,
        members: results[3].results,
        role: membership.role,
      });
    }
    if(path[0]==='labels'&&path.length===1&&req.method==='GET'){
      const labels=(await stmt(db,'SELECT name FROM labels WHERE workspace_id=? ORDER BY name',w).all()).results;
      return respond({labels:labels.map(label=>label.name)});
    }
    if (path[0] === "export" && path.length === 1 && req.method === "GET") {
      const tasks = (
        await stmt(
          db,
          "SELECT * FROM tasks WHERE workspace_id=? ORDER BY created_at,id",
          w,
        ).all()
      ).results;
      if (url.searchParams.get("format") !== "csv") return respond({ tasks });
      const fields = [
        "id",
        "title",
        "description",
        "status",
        "priority",
        "label",
        "due_date",
        "assignee_id",
      ];
      const cell = (value) => {
        const text = String(value ?? "");
        const escaped = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
        return '"' + escaped.replaceAll('"', '""') + '"';
      };
      return new Response(
        [
          fields.join(","),
          ...tasks.map((task) =>
            fields.map((field) => cell(task[field])).join(","),
          ),
        ].join("\r\n"),
        {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="relay-tasks.csv"',
            "Cache-Control": "no-store",
          },
        },
      );
    }
    if (path[0] === "tasks" && path[2] === "comments" && path.length === 3) {
      const task = await stmt(
        db,
        "SELECT id,title FROM tasks WHERE workspace_id=? AND id=?",
        w,
        path[1],
      ).first();
      if (!task) fail(404, "Task not found");
      if (req.method === "GET") {
        const comments = (
          await stmt(
            db,
            "SELECT c.id,c.author_name,c.body,c.created_at,u.name AS mentioned_name FROM task_comments c LEFT JOIN users u ON c.mentioned_id=u.id WHERE c.task_id=? ORDER BY c.id DESC LIMIT 50",
            task.id,
          ).all()
        ).results;
        return respond({ comments });
      }
      if (req.method === "POST") {
        const { text, mentioned_id } = await body(
          req,
          z.object({ text: z.string().trim().min(1).max(2000),mentioned_id:z.string().uuid().optional() }).strict(),
        );
        let mention='';
        if(mentioned_id){
          await member(db,w,{id:mentioned_id});
          const recipient=await stmt(db,'SELECT name FROM users WHERE id=?',mentioned_id).first();
          mention=' and mentioned @'+recipient.name;
        }
        await db.batch([
          stmt(
            db,
            "INSERT INTO task_comments (task_id,author_id,author_name,body,created_at,mentioned_id) VALUES (?,?,?,?,?,?)",
            task.id,
            user.id,
            user.name,
            text,
            start,
            mentioned_id??null,
          ),
          event(db, w, user, "commented on “" + task.title + "”"+mention, start),
        ]);
        return respond({ ok: true }, 201);
      }
    }
    if (path[0] === "tasks" && path.length === 1) {
      if (req.method === "GET") {
        const limit = Math.min(
          100,
          Math.max(1, Math.trunc(Number(url.searchParams.get("limit")) || 50)),
        );
        const offset = Math.min(
          1000000,
          Math.max(0, Math.trunc(Number(url.searchParams.get("offset")) || 0)),
        );
        return respond({
          tasks: (
            await stmt(
              db,
              "SELECT * FROM tasks WHERE workspace_id=? ORDER BY created_at DESC,id LIMIT ? OFFSET ?",
              w,
              limit,
              offset,
            ).all()
          ).results,
          limit,
          offset,
        });
      }
      if (req.method === "POST") {
        const d = { ...taskDefaults, ...(await body(req, taskSchema)) },
          id = crypto.randomUUID();
        await db.transaction(async (tx) => {
          await stmt(
            tx,
            "SELECT id FROM workspaces WHERE id=? FOR UPDATE",
            w,
          ).first();
          const count = await stmt(
            tx,
            "SELECT COUNT(*) AS n FROM tasks WHERE workspace_id=?",
            w,
          ).first();
          if (count.n >= 1000)
            fail(409, "Workspace task limit reached (1,000)");
          if (d.assignee_id) await member(tx, w, { id: d.assignee_id });
          await stmt(
            tx,
            "INSERT INTO tasks (id,workspace_id,title,description,status,priority,label,due_date,assignee_id,checklist,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?)",
            id,
            w,
            d.title,
            d.description,
            d.status,
            d.priority,
            d.label,
            d.due_date,
            d.assignee_id,
            JSON.stringify(d.checklist),
            start,
            start,
          ).run();
          await event(tx, w, user, "created “" + d.title + "”", start, id).run();
        });
        return respond({ id, ...d, version: 1 }, 201);
      }
    }
    if(path[0]==='tasks'&&path[2]==='position'&&path.length===3&&req.method==='PATCH'){
      const version=Number(req.headers.get('if-match'));
      if(!Number.isSafeInteger(version)||version<1)fail(428,'If-Match task version required');
      const {status,before}=await body(req,z.object({status:z.enum(['backlog','progress','review','done']),before:z.string().uuid().nullable()}).strict());
      await db.transaction(async tx=>{
        await stmt(tx,'SELECT id FROM workspaces WHERE id=? FOR UPDATE',w).first();
        const rows=(await stmt(tx,'SELECT id,title,status,version FROM tasks WHERE workspace_id=? AND (id=? OR status=?) ORDER BY sort_position,created_at,id FOR UPDATE',w,path[1],status).all()).results;
        const moved=rows.find(task=>task.id===path[1]);
        if(!moved)fail(404,'Task not found');
        if(moved.version!==version)fail(409,'This task changed. Refresh and try again.');
        const sequence=rows.filter(task=>task.id!==moved.id).map(task=>task.id);
        const index=before===null?sequence.length:sequence.indexOf(before);
        if(index<0)fail(409,'The destination changed. Refresh and try again.');
        sequence.splice(index,0,moved.id);
        await stmt(tx,'UPDATE tasks t SET sort_position=rank.ordinality,status=?,version=version+1,updated_at=? FROM unnest(?::text[]) WITH ORDINALITY AS rank(id,ordinality) WHERE t.workspace_id=? AND t.id=rank.id AND (t.status<>? OR t.sort_position<>rank.ordinality)',status,start,sequence,w,status).run();
        await event(tx,w,user,'moved “'+moved.title+'”',start).run();
      });
      return respond({ok:true});
    }
    if (
      path[0] === "tasks" &&
      path.length === 2 &&
      ["PATCH", "DELETE"].includes(req.method)
    ) {
      const version = Number(req.headers.get("if-match"));
      if (!Number.isSafeInteger(version) || version < 1)
        fail(428, "If-Match task version required");
      const old = await stmt(
        db,
        "SELECT * FROM tasks WHERE id=? AND workspace_id=?",
        path[1],
        w,
      ).first();
      if (!old) fail(404, "Task not found");
      let query, message;
      if (req.method === "PATCH") {
        const patch = await body(req, taskPatch);
        if (patch.assignee_id) await member(db, w, { id: patch.assignee_id });
        const d = { ...old, ...patch };
        query = stmt(
          db,
          "UPDATE tasks SET title=?,description=?,status=?,priority=?,label=?,due_date=?,assignee_id=?,checklist=?,version=version+1,updated_at=? WHERE id=? AND workspace_id=? AND version=?",
          d.title,
          d.description,
          d.status,
          d.priority,
          d.label,
          d.due_date,
          d.assignee_id,
          JSON.stringify(d.checklist),
          start,
          path[1],
          w,
          version,
        );
        message =
          d.status === old.status
            ? "updated “" + d.title + "”"
            : "updated “" +
              d.title +
              "” (" +
              old.status +
              " → " +
              d.status +
              ")";
      } else {
        query = stmt(
          db,
          "DELETE FROM tasks WHERE id=? AND workspace_id=? AND version=?",
          path[1],
          w,
          version,
        );
        message = "deleted “" + old.title + "”";
      }
      const result = await db.batch([
        query,
        { ifChanged: 0, statement: event(db, w, user, message, start, old.id) },
      ]);
      if (!result[0].meta.changes)
        fail(409, "This task changed. Refresh and try again.");
      return respond({ ok: true, version: version + 1 });
    }
    if (path[0] === "invites" && req.method === "POST") {
      if (membership.role !== "owner") fail(403, "Owner access required");
      const { role, email } = await body(
        req,
        z
          .object({
            role: z.enum(["editor", "viewer"]),
            email: z.string().trim().toLowerCase().email().max(254),
          })
          .strict(),
      );
      const token = crypto.randomUUID() + crypto.randomUUID(),
        expires = start + 86400000;
      await db.batch([
        stmt(
          db,
          "INSERT INTO invites (token_hash,workspace_id,role,expires_at,recipient_email) VALUES (?,?,?,?,?)",
          await hash(token),
          w,
          role,
          expires,
          email,
        ),
        event(db, w, user, "created a " + role + " invitation", start),
      ]);
      return respond(
        {
          token,
          link: url.origin + "/#invite=" + encodeURIComponent(token),
          expires_at: expires,
        },
        201,
      );
    }
    if (path[0] === "invites" && path.length === 1 && req.method === "DELETE") {
      if (membership.role !== "owner") fail(403, "Owner access required");
      const { token } = await body(
        req,
        z.object({ token: z.string().min(32).max(128) }).strict(),
      );
      await db.batch([
        stmt(
          db,
          "DELETE FROM invites WHERE workspace_id=? AND token_hash=?",
          w,
          await hash(token),
        ),
        {
          ifChanged: 0,
          statement: event(db, w, user, "revoked an invitation", start),
        },
      ]);
      return respond({ ok: true });
    }
    if (path[0] === "members" && path.length === 2 && req.method === "DELETE") {
      if (membership.role !== "owner") fail(403, "Owner access required");
      if (path[1] === user.id) fail(409, "The owner cannot be removed");
      await db.batch([
        stmt(
          db,
          "DELETE FROM members WHERE workspace_id=? AND user_id=? AND role!='owner'",
          w,
          path[1],
        ),
        {
          ifChanged: 0,
          statement: stmt(
            db,
            "UPDATE tasks SET assignee_id=NULL,version=version+1,updated_at=? WHERE workspace_id=? AND assignee_id=?",
            start,
            w,
            path[1],
          ),
        },
        {
          ifChanged: 0,
          statement: event(db, w, user, "removed a workspace member", start),
        },
      ]);
      return respond({ ok: true });
    }
    if (path[0] === "members" && path.length === 2 && req.method === "PATCH") {
      if (membership.role !== "owner") fail(403, "Owner access required");
      const { role } = await body(
        req,
        z.object({ role: z.enum(["editor", "viewer"]) }).strict(),
      );
      const [changed] = await db.batch([
        stmt(
          db,
          "UPDATE members SET role=? WHERE workspace_id=? AND user_id=? AND role<>'owner'",
          role,
          w,
          path[1],
        ),
        {
          ifChanged: 0,
          statement: event(
            db,
            w,
            user,
            "changed a member role to " + role,
            start,
          ),
        },
      ]);
      if (!changed.meta.changes) fail(404, "Editable member not found");
      return respond({ ok: true });
    }
    if (path[0] === "monitoring" && req.method === "GET") {
      if (membership.role !== "owner") fail(403, "Owner access required");
      const since = start - 86400000;
      const rows = await stmt(
        db,
        "SELECT * FROM metrics WHERE workspace_id=? AND created_at>? ORDER BY created_at DESC LIMIT 2000",
        w,
        since,
      ).all();
      const durations = rows.results
          .map((r) => r.duration)
          .sort((a, b) => a - b),
        n = durations.length;
      return respond({
        window: "Last 24 hours · latest 2,000 requests",
        requests: n,
        errors: rows.results.filter((r) => r.status >= 500).length,
        p95_ms: n ? durations[Math.ceil(n * 0.95) - 1] : null,
        logs: rows.results.slice(0, 30),
        database: "connected",
        checked_at: new Date().toISOString(),
      });
    }
    if (path[0] === "events" && req.method === "GET") {
      let cursor = Math.max(
          0,
          Number(
            req.headers.get("last-event-id") || url.searchParams.get("after"),
          ) || 0,
        ),
        closed = false,
        timer,
        unsubscribe,
        polling = false,
        pending = false;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          const end = () => {
            if (!closed) {
              closed = true;
              clearTimeout(timer);
              unsubscribe?.();
              req.signal.removeEventListener("abort", end);
              try {
                controller.close();
              } catch {}
            }
          };
          req.signal.addEventListener("abort", end, { once: true });
          const poll = async () => {
            if (closed) return;
            if (polling) {
              pending = true;
              return;
            }
            polling = true;
            clearTimeout(timer);
            try {
              const currentIdentity = await resolveIdentity();
              if (currentIdentity?.id !== user.id) {
                end();
                return;
              }
              await member(db, w, user);
              const rows = await stmt(
                db,
                `SELECT e.id,e.actor,e.message,e.created_at,e.task_id,to_jsonb(t) AS task
                 FROM events e LEFT JOIN tasks t ON t.workspace_id=e.workspace_id AND t.id=e.task_id
                 WHERE e.workspace_id=? AND e.id>? ORDER BY e.id LIMIT 100`,
                w,
                cursor,
              ).all();
              if (closed) return;
              if (
                controller.desiredSize !== null &&
                controller.desiredSize < 0
              ) {
                end();
                return;
              }
              for (const e of rows.results) {
                cursor = e.id;
                controller.enqueue(
                  encoder.encode(
                    "id: " +
                      e.id +
                      "\nevent: update\ndata: " +
                      JSON.stringify(e) +
                      "\n\n",
                  ),
                );
              }
              controller.enqueue(encoder.encode(": heartbeat\n\n"));
              if (Date.now() - start > 55000) {
                end();
                return;
              }
              timer = setTimeout(
                poll,
                pending || rows.results.length === 100
                  ? 0
                  : db.subscribe
                    ? 12000
                    : 2500,
              );
            } catch {
              end();
            } finally {
              polling = false;
              pending = false;
            }
          };
          unsubscribe = db.subscribe?.(w, () => void poll());
          void poll();
        },
        cancel() {
          closed = true;
          clearTimeout(timer);
          unsubscribe?.();
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
        },
      });
    }
    fail(404, "Endpoint not found");
  } catch (e) {
    status =
      e instanceof ApiError ? e.status : path[0] === "health" ? 503 : 500;
    if (status === 500)
      console.error(
        JSON.stringify({
          level: "error",
          message: "API failure",
          code: e.code ?? "UNKNOWN",
          route: path[0],
          request_id: req.headers.get("x-request-id"),
        }),
      );
    return respond(
      {
        error:
          status === 500
            ? "Unexpected server error"
            : status === 503
              ? "Database unavailable"
              : e.message,
      },
      status,
    );
  } finally {
    if (allowedWorkspace && path[0] !== "events" && path[0] !== "monitoring")
      try {
        await stmt(
          db,
          "INSERT INTO metrics (workspace_id,method,route,status,duration,created_at) VALUES (?,?,?,?,?,?)",
          allowedWorkspace,
          req.method,
          path[0],
          status,
          Date.now() - start,
          start,
        ).run();
      } catch {
        console.error(JSON.stringify({ event: "metrics_persistence_failed" }));
      }
  }
}
