#!/bin/sh
# Start a throwaway copy of the app beside whatever already holds 3010/5173
# (usually the Docker deployment): fresh seeded SQLite DB, backend on
# $UAT_API_PORT, Vite dev server on $UAT_WEB_PORT proxying to it.
# Logs, DB and the started process groups (pids) live in $UAT_DIR; the path of
# the latest run is kept in $UAT_STATE so scripts/uat/stop.sh can find it.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
UAT_API_PORT=${UAT_API_PORT:-3110}
UAT_WEB_PORT=${UAT_WEB_PORT:-5273}
UAT_STATE=${UAT_STATE:-${TMPDIR:-/tmp}/chore-uat.current}
UAT_DIR=${UAT_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/chore-uat.XXXXXX")}
DB="file:$UAT_DIR/uat.db"

for p in "$UAT_API_PORT" "$UAT_WEB_PORT"; do
  if lsof -ti:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $p busy (scripts/uat/stop.sh?)" >&2; exit 1; fi
done

cd "$ROOT/backend"
DATABASE_URL=$DB npx prisma db push --skip-generate >"$UAT_DIR/db.log" 2>&1
DATABASE_URL=$DB npm run -s prisma:seed >>"$UAT_DIR/db.log" 2>&1

# Each service runs in its own session (setsid), so its pid is also the process
# group id and stop.sh can kill npx and the node child it spawns together.
: >"$UAT_DIR/pids"
echo "$UAT_DIR" >"$UAT_STATE"
# Until the health check passes, any exit (error, timeout, Ctrl-C, kill) stops
# whatever was launched so far.
up=0
trap '[ "$up" = 1 ] || UAT_DIR=$UAT_DIR sh "$ROOT/scripts/uat/stop.sh" >/dev/null 2>&1' EXIT
trap 'exit 130' INT TERM HUP

# NTFY/SMTP pointed nowhere so UAT never sends real notifications.
PORT=$UAT_API_PORT DATABASE_URL=$DB NTFY_BASE_URL=http://127.0.0.1:9 SMTP_HOST= \
  setsid npx ts-node --transpile-only src/server.ts >"$UAT_DIR/backend.log" 2>&1 </dev/null &
echo $! >>"$UAT_DIR/pids"

cd "$ROOT/frontend"
FRONTEND_PORT=$UAT_WEB_PORT API_PROXY_TARGET=http://localhost:$UAT_API_PORT \
  setsid npx vite >"$UAT_DIR/frontend.log" 2>&1 </dev/null &
echo $! >>"$UAT_DIR/pids"

timeout 60 sh -c "until curl -sf localhost:$UAT_WEB_PORT/api/health >/dev/null; do sleep 1; done" || {
  echo "did not come up; see $UAT_DIR/*.log (stopping what was started)" >&2; exit 1; }
up=1
echo "UAT app: http://localhost:$UAT_WEB_PORT  (api :$UAT_API_PORT, logs+db: $UAT_DIR)"
