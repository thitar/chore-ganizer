# Issue Tracker: GitHub

Issues for this repo live in **GitHub Issues** for `thitar/chore-ganizer`.

- Create issues with: `gh issue create`
- List issues with: `gh issue list`
- Read an issue with: `gh issue view <number> --json title,body,labels,comments` (plain `gh issue view` has printed nothing here)
- The repo remote is `git@github.com:thitar/chore-ganizer.git`

## Writing issues

- Point at code by file and symbol, never by line number: `assignment.service.ts` → `getAll`, not `assignment.service.ts` L129. Line numbers go stale with the next edit, often before anyone picks up the issue; symbol names survive. This applies to issues filed from any review, including architecture reviews (`improve-codebase-architecture`), whose report itself is a third-party skill output.

## PRs as a request surface

`off` — triage skills do not treat pull requests as incoming work items. Flip to `on`
if you want external PRs to appear in the triage queue.
