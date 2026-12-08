CREATE TABLE users (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at bigint NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE workspaces (
  id text PRIMARY KEY, name text NOT NULL, created_at bigint NOT NULL
);
CREATE TABLE members (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','editor','viewer')),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX members_user ON members(user_id);
CREATE TABLE tasks (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL, description text NOT NULL,
  status text NOT NULL CHECK (status IN ('backlog','progress','review','done')),
  priority text NOT NULL CHECK (priority IN ('low','medium','high')),
  label text NOT NULL, due_date text, version integer NOT NULL CHECK (version > 0),
  created_at bigint NOT NULL, updated_at bigint NOT NULL
);
CREATE INDEX tasks_workspace ON tasks(workspace_id, updated_at DESC);
CREATE TABLE events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor text NOT NULL, message text NOT NULL, created_at bigint NOT NULL
);
CREATE INDEX events_workspace ON events(workspace_id, id);
CREATE TABLE invites (
  token_hash text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('editor','viewer')), expires_at bigint NOT NULL
);
CREATE INDEX invites_expiry ON invites(expires_at);
CREATE TABLE metrics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  method text NOT NULL, route text NOT NULL, status integer NOT NULL,
  duration integer NOT NULL, created_at bigint NOT NULL
);
CREATE INDEX metrics_workspace_time ON metrics(workspace_id, created_at DESC);
CREATE INDEX metrics_expiry ON metrics(created_at);
CREATE TABLE rate_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at bigint NOT NULL);
CREATE INDEX rate_limits_expiry ON rate_limits(expires_at);
