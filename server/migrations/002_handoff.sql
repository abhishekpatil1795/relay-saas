ALTER TABLE members ADD COLUMN handoff_seen bigint NOT NULL DEFAULT 0;
ALTER TABLE invites ADD COLUMN recipient_email text;
DELETE FROM invites WHERE recipient_email IS NULL;
ALTER TABLE invites ALTER COLUMN recipient_email SET NOT NULL;
ALTER TABLE tasks ADD COLUMN assignee_id text REFERENCES users(id) ON DELETE SET NULL;
CREATE TABLE task_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id text NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id text REFERENCES users(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  body text NOT NULL,
  created_at bigint NOT NULL
);
CREATE INDEX task_comments_timeline ON task_comments(task_id,id DESC);

CREATE FUNCTION relay_record_event(project_id text, actor_name text, details text, event_time bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Allocate event IDs in commit order within each workspace.
  PERFORM pg_advisory_xact_lock(hashtextextended(project_id, 2871));
  INSERT INTO events(workspace_id,actor,message,created_at)
    VALUES (project_id,actor_name,details,event_time);
  PERFORM pg_notify('relay_events',project_id);
END;
$$;
