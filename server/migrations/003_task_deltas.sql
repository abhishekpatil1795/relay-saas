ALTER TABLE events ADD COLUMN task_id text;
CREATE FUNCTION relay_record_event(project_id text, actor_name text, details text, event_time bigint, changed_task text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(project_id,2871));
  INSERT INTO events(workspace_id,actor,message,created_at,task_id)
    VALUES (project_id,actor_name,details,event_time,changed_task);
  PERFORM pg_notify('relay_events',project_id);
END;
$$;
