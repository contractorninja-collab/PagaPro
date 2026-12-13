-- Apply only after the verified tenant-aware deployment serves production.
-- Invalidate the superseded credential and its existing pooled connections'
-- table access, rather than leaving a route around the company policies.
ALTER ROLE pagapro_runtime NOLOGIN;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA pagapro FROM pagapro_runtime;
REVOKE ALL PRIVILEGES ON SCHEMA pagapro FROM pagapro_runtime;
DO $retire$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT c.relname FROM pg_policy pol JOIN pg_class c ON c.oid=pol.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='pagapro' AND pol.polname='pagapro_backend'
      AND pol.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='pagapro_runtime')]
  LOOP
    EXECUTE format('DROP POLICY pagapro_backend ON pagapro.%I',p.relname);
  END LOOP;
END $retire$;
