#!/bin/sh
# Commands:  start (default) | migrate
set -eu
case "${1:-start}" in
  migrate)
    # Owner/migrator credentials only here; the running API uses the least-privilege app_runtime role.
    : "${MIGRATOR_DATABASE_URL:?MIGRATOR_DATABASE_URL is required for migrate}"
    DATABASE_URL="$MIGRATOR_DATABASE_URL" npx prisma migrate deploy
    if [ -n "${RUNTIME_DB_PASSWORD:-}" ]; then
      psql "$MIGRATOR_DATABASE_URL" -v ON_ERROR_STOP=1 -v runtime_password="$RUNTIME_DB_PASSWORD" -f /app/deploy/db/roles.sql
    fi
    ;;
  start)
    exec node dist/main.js
    ;;
  *)
    exec "$@"
    ;;
esac
