-- =============================================================================
-- Least-privilege runtime role.
--
-- Run ONCE per environment, AFTER migrations, as the migration/owner role:
--
--   psql "$MIGRATOR_DATABASE_URL" \
--        -v ON_ERROR_STOP=1 \
--        -v runtime_password="$RUNTIME_DB_PASSWORD" \
--        -f deploy/db/roles.sql
--
-- The application connects as app_runtime (DATABASE_URL). Migrations and the
-- seed script connect as the owner role (MIGRATOR_DATABASE_URL). app_runtime can
-- never alter the schema, drop the audit trigger, or UPDATE/DELETE/TRUNCATE
-- audit_logs.
-- Re-running is safe: the password is refreshed and grants are re-applied.
-- =============================================================================

SELECT format('CREATE ROLE app_runtime LOGIN PASSWORD %L', :'runtime_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime')
\gexec

SELECT format('ALTER ROLE app_runtime PASSWORD %L', :'runtime_password')
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO app_runtime', current_database())
\gexec

GRANT USAGE ON SCHEMA public TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;

-- Prisma bookkeeping is owner-only.
REVOKE ALL ON TABLE _prisma_migrations FROM app_runtime;

-- Audit trail: INSERT + SELECT only.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM app_runtime;

-- Future tables created by the owner role get the same default grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;

-- Allow the nightly worker to run the counter safety net.
GRANT EXECUTE ON FUNCTION reconcile_counters() TO app_runtime;
