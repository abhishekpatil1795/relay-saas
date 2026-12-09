CREATE TABLE discord_delivery (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  delivered_through bigint NOT NULL
);
