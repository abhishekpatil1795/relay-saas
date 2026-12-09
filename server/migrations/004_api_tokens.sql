CREATE TABLE api_tokens (
  id text PRIMARY KEY,
  token_hash text UNIQUE NOT NULL,
  workspace_id text NOT NULL,
  user_id text NOT NULL,
  label text NOT NULL,
  expires_at bigint NOT NULL,
  FOREIGN KEY (workspace_id,user_id) REFERENCES members(workspace_id,user_id) ON DELETE CASCADE
);
CREATE INDEX api_tokens_member ON api_tokens(workspace_id,user_id);
CREATE INDEX api_tokens_expiry ON api_tokens(expires_at);
