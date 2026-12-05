# Coding Standards

Read during code review. Mechanical rules (which file may call what) are enforced by `scripts/check-conventions.sh` and do not appear here; this file holds the judgement calls a script cannot make.

## Frontend

- **Invalidation rows cover every embedding view.** When a diff adds or edits a row in `INVALIDATIONS` (`frontend/src/lib/queryInvalidation.ts`), or changes what a mutation touches, check every response type in `frontend/src/api/*.ts` that embeds the changed entity (user `color`/`name`, template `title`/`points`, chore status/due date). Each query whose data embeds it belongs in the row. Example: a user's colour appears in assignments, overdue, calendar, recurring chores, points/leaderboards and game leaderboards.
- **Parameter mapping lives in `frontend/src/api/`.** Components and hooks use frontend names (`userId`, `templateId`); only the API module translates to backend names (`assignedToId`, `choreTemplateId`).

## Scripts

- **Background processes have an owner and a cleanup path.** A script that launches long-running processes records exactly what it started (pids or process groups) and its stop path kills only those — never "whatever listens on port N". Until it reports ready, any exit (error, timeout, Ctrl-C, kill) stops what was already launched. Reference: `scripts/uat/start.sh` / `stop.sh`.
