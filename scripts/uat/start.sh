#!/bin/sh
# Start a throwaway copy of the app beside whatever already holds 3010/5173
# (usually the Docker deployment): fresh seeded SQLite DB, backend on
# $UAT_API_PORT, Vite dev server on $UAT_WEB_PORT proxying to it.
# Stop with scripts/uat/stop.sh. Logs + DB live in $UAT_DIR.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
UAT_API_PORT=${UAT_API_PORT:-3110}
UAT_WEB_PORT=${UAT_WEB_PORT:-5273}
UAT_DIR=${UAT_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/chore-uat.XXXXXX")}
DB="file:$UAT_DIR/uat.db"

for p in "$UAT_API_PORT" "$UAT_WEB_PORT"; do
  if lsof -ti:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $p busy (scripts/uat/stop.sh?)" >&2; exit 1; fi
done

cd "$ROOT/backend"
DATABASE_URL=$DB npx prisma db push --skip-generate >"$UAT_DIR/db.log" 2>&1
DATABASE_URL=$DB npm run -s prisma:seed >>"$UAT_DIR/db.log" 2>&1

# NTFY/SMTP pointed nowhere so UAT never sends real notifications.
PORT=$UAT_API_PORT DATABASE_URL=$DB NTFY_BASE_URL=http://127.0.0.1:9 SMTP_HOST= \
  nohup npx ts-node --transpile-only src/server.ts >"$UAT_DIR/backend.log" 2>&1 &

cd "$ROOT/frontend"
FRONTEND_PORT=$UAT_WEB_PORT API_PROXY_TARGET=http://localhost:$UAT_API_PORT \
  nohup npx vite >"$UAT_DIR/frontend.log" 2>&1 &

timeout 60 sh -c "until curl -sf localhost:$UAT_WEB_PORT/api/health >/dev/null; do sleep 1; done" || {
  echo "did not come up; see $UAT_DIR/*.log" >&2; exit 1; }
echo "UAT app: http://localhost:$UAT_WEB_PORT  (api :$UAT_API_PORT, logs+db: $UAT_DIR)"
