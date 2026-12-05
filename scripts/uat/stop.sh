#!/bin/sh
# Stop the copy started by scripts/uat/start.sh: kills only the process groups
# it recorded in $UAT_DIR/pids (default: the latest run, via $UAT_STATE).
UAT_STATE=${UAT_STATE:-${TMPDIR:-/tmp}/chore-uat.current}
UAT_DIR=${UAT_DIR:-$(cat "$UAT_STATE" 2>/dev/null)}
if [ -z "$UAT_DIR" ] || [ ! -f "$UAT_DIR/pids" ]; then
  echo "no UAT run recorded (set UAT_DIR to the run's logs+db dir)" >&2; exit 1
fi
while read -r pgid; do
  [ -n "$pgid" ] && kill -- "-$pgid" 2>/dev/null
done <"$UAT_DIR/pids"
rm -f "$UAT_DIR/pids"
[ "$(cat "$UAT_STATE" 2>/dev/null)" = "$UAT_DIR" ] && rm -f "$UAT_STATE"
echo "stopped UAT run in $UAT_DIR"
