#!/bin/sh
# Stop the copy started by scripts/uat/start.sh (kills the port listeners, not npm wrappers).
for p in "${UAT_API_PORT:-3110}" "${UAT_WEB_PORT:-5273}"; do
  lsof -ti:"$p" -sTCP:LISTEN | xargs -r kill
done
