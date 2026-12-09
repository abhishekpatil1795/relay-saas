ALTER TABLE tasks ADD COLUMN checklist jsonb NOT NULL DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN sort_position integer NOT NULL DEFAULT 0;
CREATE INDEX task_order ON tasks(workspace_id,status,sort_position,created_at,id);

CREATE TABLE labels (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  PRIMARY KEY(workspace_id,name)
);
INSERT INTO labels(workspace_id,name)
  SELECT DISTINCT workspace_id,label FROM tasks;

CREATE FUNCTION relay_register_label() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO labels(workspace_id,name) VALUES (NEW.workspace_id,NEW.label) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER relay_register_task_label BEFORE INSERT OR UPDATE OF label ON tasks
  FOR EACH ROW EXECUTE FUNCTION relay_register_label();
ALTER TABLE tasks ADD FOREIGN KEY (workspace_id,label) REFERENCES labels(workspace_id,name) ON DELETE CASCADE;

ALTER TABLE task_comments ADD COLUMN mentioned_id text REFERENCES users(id) ON DELETE SET NULL;
