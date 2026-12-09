ALTER TABLE users ADD COLUMN email_verified_at bigint;
CREATE TABLE email_access_tokens (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at bigint NOT NULL
);
CREATE INDEX email_access_expiry ON email_access_tokens(expires_at);
CREATE INDEX email_access_user ON email_access_tokens(user_id);
