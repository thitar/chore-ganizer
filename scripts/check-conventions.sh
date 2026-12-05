#!/bin/sh
# Mechanical conventions no type-checker catches. Each rule: a pattern that may
# only appear in one owner file. Run from anywhere: sh scripts/check-conventions.sh
# Wired into .github/workflows/quality.yml (job: conventions).
cd "$(dirname "$0")/.." || exit 2
fail=0

# only_in <pattern> <owner file> <why> <search paths...>
only_in() {
  pattern=$1 owner=$2 why=$3
  shift 3
  hits=$(git grep --untracked -nE "$pattern" -- "$@" ':!*__tests__*' ':!*.test.ts' ':!*.test.tsx' ":!$owner" \
    | grep -vE '^[^:]+:[0-9]+:[[:space:]]*(//|\*|/\*)')  # skip comment lines
  if [ -n "$hits" ]; then
    printf 'FAIL: %s\n  only allowed in %s\n%s\n\n' "$why" "$owner" "$hits"
    fail=1
  fi
}

only_in 'axios\.create\(' frontend/src/lib/apiClient.ts \
  'API modules must use createApiClient(); a raw axios.create() drops the CSRF header' \
  frontend/src

only_in 'invalidateQueries\(' frontend/src/lib/queryInvalidation.ts \
  'hooks/pages must announce(queryClient, event); add the event row to INVALIDATIONS' \
  frontend/src

only_in 'pointLog\.(create|createMany|update|updateMany|delete|deleteMany|upsert)\(' backend/src/services/points.ledger.ts \
  'PointLog writes must go through withLedger() (lifetimePoints cache + badges)' \
  backend/src

if ! git grep --untracked -nF "res.cookie('XSRF-TOKEN'" -- backend/src/middleware/csrf.ts \
    | grep -qvE '^[^:]+:[0-9]+:[[:space:]]*(//|\*|/\*)'; then
  printf "FAIL: backend/src/middleware/csrf.ts must call res.cookie('XSRF-TOKEN', ...) with the string literal\n  (CodeQL js/missing-token-validation does not follow constants)\n\n"
  fail=1
fi

[ "$fail" -eq 0 ] && echo 'conventions: ok'
exit "$fail"
