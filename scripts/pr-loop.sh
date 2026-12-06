#!/usr/bin/env bash
# Compact PR review-loop helper: prints only what needs acting on.
#   scripts/pr-loop.sh checks   [pr]        failing/pending checks + their ##[error] lines
#   scripts/pr-loop.sh findings [pr]        bot findings (hermes' latest Findings, graphify inline comments)
#   scripts/pr-loop.sh wait     [pr] [sha]  block until checks finish and hermes reviewed <sha>
#                                           (default: PR head), then print checks + findings
#   scripts/pr-loop.sh merged   <pr>        exit 0 only if the PR is MERGED; run it before any
#                                           post-merge cleanup (switching to main, deleting the branch)
# Bots: hermes-homelab-thitar reviews every push (issue comment, "Reviewed head: <sha>").
#       graphify-labs reviews only the first push (PR review + inline comments).
set -euo pipefail
cmd=${1:-}; pr=${2:-$(gh pr view --json number -q .number 2>/dev/null || true)}
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)
HERMES=hermes-homelab-thitar

# Sets $all to every check as name<TAB>state<TAB>link. On a lookup error or while
# no checks are reported yet, prints why and returns 1 - never treat that as a pass.
fetch_checks() {
  local rc=0 err
  err=$(mktemp)
  all=$(gh pr checks "$pr" --json name,state,link -q '.[] | [.name, .state, .link] | @tsv' 2>"$err") || rc=$?
  # gh exits non-zero both for lookup errors and for failing/pending checks (8); only
  # empty output plus a non-zero exit is an error (stderr minus gh's hint block).
  if [ -z "$all" ] && [ "$rc" -ne 0 ]; then
    echo "checks: lookup FAILED (gh exit $rc): $(grep -v '^hint:\|^ ' "$err" | head -3)"; rm -f "$err"; return 1
  fi
  rm -f "$err"
  if [ -z "$all" ]; then echo "checks: none reported yet"; return 1; fi
}

checks() {
  local all rows
  fetch_checks || return 1
  rows=$(awk -F'\t' '$2 != "SUCCESS" && $2 != "SKIPPED" && $2 != "NEUTRAL"' <<<"$all")
  if [ -z "$rows" ]; then echo "checks: all passed"; return; fi
  printf '%s\n' "$rows" | while IFS=$'\t' read -r name state link; do
    echo "check $name: $state"
    run=$(sed -nE 's#.*/actions/runs/([0-9]+)/job/.*#\1#p' <<<"$link")
    if [ "$state" = FAILURE ] && [ -n "$run" ]; then
      gh run view "$run" --log-failed 2>/dev/null | grep -B4 '##\[error\]' | grep -v '##\[group\]\|##\[endgroup\]' \
        | sed -E 's/^[^\t]*\t[^\t]*\t[0-9TZ:.-]+ //; s/\x1b\[[0-9;]*m//g' | uniq | head -40 | sed 's/^/  /'
    fi
  done
}

findings() {
  echo "== hermes (latest review)"
  gh api "repos/$repo/issues/$pr/comments" --paginate 2>/dev/null \
    -q "[.[] | select(.user.login | startswith(\"$HERMES\"))] | last | .body // \"(none yet)\"" \
    | awk '/^Reviewed head:|^## Verdict/ {print; next} /^## Findings/ {f=1; print; next} /^## / {f=0} f && NF'
  echo "== graphify (inline comments)"
  gh api "repos/$repo/pulls/$pr/comments" --paginate 2>/dev/null \
    -q '.[] | select(.user.login | startswith("graphify")) | "\(.path):\(.line // .original_line)  \(.body | capture("\\*\\*(?<t>[^*]+)\\*\\*").t // "?")  [\(.original_commit_id[0:7])]"' \
    || true
}

# "Merged" from a human is a claim to verify: an open or closed-unmerged PR's
# branch must not be deleted. Needs an explicit PR number, since after
# switching to main there is no current-branch PR to fall back on.
merged() {
  local state
  state=$(gh pr view "$pr" --json state -q .state 2>/dev/null) \
    || { echo "merged: lookup FAILED for PR #$pr - do not clean up" >&2; return 1; }
  if [ "$state" = MERGED ]; then echo "PR #$pr: MERGED"; return 0; fi
  echo "PR #$pr is $state, not MERGED - do not clean up" >&2; return 1
}

wait_review() {
  local sha=${3:-$(gh pr view "$pr" --json headRefOid -q .headRefOid 2>/dev/null)}
  # --watch returns at once while no checks are reported yet or the lookup fails,
  # so first wait until the lookup returns real checks.
  local all
  for _ in $(seq 1 30); do fetch_checks >/dev/null && break; sleep 20; done  # ~10 min
  gh pr checks "$pr" --watch --interval 20 >/dev/null 2>&1 || true
  local reviewed=no
  for _ in $(seq 1 45); do  # ~15 min
    if gh api "repos/$repo/issues/$pr/comments" --paginate 2>/dev/null \
      -q ".[] | select(.user.login | startswith(\"$HERMES\")) | .body" | grep -q "Reviewed head: ${sha:0:7}"; then
      reviewed=yes; break
    fi
    sleep 20
  done
  echo "head ${sha:0:7} (hermes reviewed it: $reviewed)"; checks || true; findings
}

[ -n "$pr" ] || case "$cmd" in checks|findings|wait|merged) echo "no PR for this branch; pass a PR number" >&2; exit 2;; esac
case "$cmd" in
  checks) checks ;;
  findings) findings ;;
  wait) wait_review "$@" ;;
  merged) merged ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
