#!/bin/sh
# Typecheck backend/ and frontend/ the way CI does: each package seeing only its
# own node_modules. In place, TypeScript walks up from each package and silently
# borrows types/packages from the repo-root node_modules (Playwright tooling) or
# any node_modules above the repo (e.g. ~/node_modules), so a local pass can
# still fail in CI. This copies the working-tree sources to a temp dir with no
# node_modules ancestors and symlinks each package's own node_modules in.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
# Absolute base dir: the ancestor walk below never reaches / from a relative path.
base=$(cd "${TMPDIR:-/tmp}" 2>/dev/null && pwd) || base=/tmp
TMP=$(mktemp -d "$base/typecheck-isolated.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
trap 'exit 130' INT TERM HUP

d=$TMP
while [ "$d" != / ]; do
  d=$(dirname "$d")
  [ -e "$d/node_modules" ] && { echo "$d/node_modules is an ancestor of $TMP; set TMPDIR elsewhere" >&2; exit 2; }
done

for pkg in backend frontend; do
  mkdir "$TMP/$pkg"
  (cd "$ROOT/$pkg" && tar cf - --exclude=./node_modules --exclude=./dist --exclude='*.db' .) | (cd "$TMP/$pkg" && tar xf -)
  ln -s "$ROOT/$pkg/node_modules" "$TMP/$pkg/node_modules"
done

fail=0
run() { echo "== $1: $2"; (cd "$TMP/$1" && sh -c "$2") || fail=1; }
run backend 'node_modules/.bin/tsc --noEmit'
run frontend 'node_modules/.bin/tsc --noEmit'
run frontend 'node_modules/.bin/tsc -p tsconfig.node.json --noEmit'

[ "$fail" -eq 0 ] && echo 'typecheck (isolated): ok'
exit "$fail"
