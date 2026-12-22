#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "[entrypoint] Applying Prisma migrations..."
  ./node_modules/.bin/prisma migrate deploy
fi

exec "$@"
