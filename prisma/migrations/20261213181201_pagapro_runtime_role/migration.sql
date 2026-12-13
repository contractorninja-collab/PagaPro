-- Backend-only role. A login password is provisioned separately, never in git.
-- This role cannot administer PostgreSQL, change schemas, or bypass RLS.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pagapro_runtime') THEN
    CREATE ROLE pagapro_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END
$role$;

DO $access$
DECLARE
  target_schema text := current_schema();
  target_table record;
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO pagapro_runtime', target_schema);
  FOR target_table IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = target_schema AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', target_schema, target_table.relname);
    IF target_table.relname = '_prisma_migrations' THEN
      EXECUTE format('GRANT SELECT ON TABLE %I.%I TO pagapro_runtime', target_schema, target_table.relname);
      EXECUTE format('CREATE POLICY pagapro_backend ON %I.%I FOR SELECT TO pagapro_runtime USING (true)', target_schema, target_table.relname);
    ELSE
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO pagapro_runtime', target_schema, target_table.relname);
      -- Custom sessions and tenant/salary capabilities are enforced by the
      -- server. This is a backend-role boundary, not a tenant identity policy.
      EXECUTE format('CREATE POLICY pagapro_backend ON %I.%I TO pagapro_runtime USING (true) WITH CHECK (true)', target_schema, target_table.relname);
    END IF;
  END LOOP;
END
$access$;
