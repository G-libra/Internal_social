
#!/bin/sh
set -eu

run_migrations() {
  : "${MIGRATOR_DATABASE_URL:?MIGRATOR_DATABASE_URL is required}"

  echo "Running Prisma migrations..."

  DATABASE_URL="$MIGRATOR_DATABASE_URL" npx prisma migrate deploy

  if [ -n "${RUNTIME_DB_PASSWORD:-}" ]; then
    echo "Configuring app_runtime database role..."

    psql "$MIGRATOR_DATABASE_URL" \
      -v ON_ERROR_STOP=1 \
      -v runtime_password="$RUNTIME_DB_PASSWORD" \
      -f /app/deploy/db/roles.sql
  fi

  echo "Database migrations completed."
}

case "${1:-start}" in
  migrate)
    run_migrations
    ;;
  start)
    run_migrations
    echo "Starting NestJS application..."
    exec node dist/main.js
    ;;
  *)
    exec "$@"
    ;;
esac
