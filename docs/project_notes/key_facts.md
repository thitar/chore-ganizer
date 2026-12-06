# Key Facts

Non-sensitive project configuration and reference information.

## ⚠️ Security Warning

**NEVER store passwords, API keys, or sensitive credentials in this file.**

Store secrets in `.env` (excluded via `.gitignore`) or a password manager.

---

### Project Overview

- **Name**: Chore-Ganizer
- **Stack**: Express.js + TypeScript / React 18 + TypeScript / SQLite / Prisma
- **Auth**: Express sessions (persistent SQLite-backed store via `PrismaSessionStore` — sessions survive backend restarts and are backed up with the main DB; default lifetime 30 days), bcrypt, double-submit-cookie CSRF tokens
- **Roles**: `PARENT`, `CHILD`

### Local Development

**Backend:**
- URL: `http://localhost:3010`
- Dev command: `npm run dev` (from `backend/`)
- Build command: `npm run build`

**Frontend:**
- URL: `http://localhost:5173` (Vite dev server)
- Dev command: `npm run dev` (from `frontend/`)
- Build command: `npm run build`

**API Proxy:** Frontend proxies `/api/*` to backend automatically

### Docker

**Registry:** `ghcr.io/thitar/`
**Images:** CI-published on every push to `main` by `.github/workflows/publish.yml`:
- Backend: `ghcr.io/thitar/chore-ganizer-backend:VERSION`
- Frontend: `ghcr.io/thitar/chore-ganizer-frontend:VERSION`
- Backup: `ghcr.io/thitar/chore-ganizer-backup:VERSION`

**Compose file:** `docker-compose.yml` (single file, no separate prod/dev compose files)
**Helper script:** `./docker-compose.sh` (syncs `APP_VERSION` from `backend/package.json` into `.env`, then forwards to `docker compose`)

**Ports:**
- Frontend: `3002` (host, maps to nginx port 80 in the container)
- Backend: `3010`

**Live deployment (confirmed 2026-07-13):** The app is exposed on the public internet at `https://chore.thitar.ovh` via a Caddy reverse proxy (adds HSTS w/ `preload`), not LAN-only. This matters for anything rate-limit or cookie-security related — see `LIVE-READINESS-2026-07-13.md` at repo root.

**Data directory ownership (gotcha):** The SQLite file lives at `${DATA_DIR}/chore-ganizer.db` (default `/opt/app-data/chore-ganizer/chore-ganizer.db`) as a host bind mount. The backend server runs as container `appuser` = **uid 1001**, but the host user is uid 1000. For the container to write, the data dir/db must be world-writable (`chmod 777` dir / `666` db) or owned by 1001 — otherwise the backend throws `attempt to write a readonly database`. The container entrypoint runs `prisma db push` but **cannot** seed (no `ts-node` in the `--omit=dev` runtime image); seed from the host (`cd backend && DATABASE_URL="file:${DATA_DIR}/chore-ganizer.db" npx prisma db seed`). After deleting/re-seeding the DB, restart the backend (open connections cache read-only state per connection).

### GitHub Identities

Each contributor acts on `thitar/chore-ganizer` under its own account (keys live outside the repo, never here):

| Contributor | GitHub account | Runs on | Notes |
|---|---|---|---|
| Thitar (human) | `thitar` | ema.lab | Approves and merges PRs |
| Claude Code | `claude-thitar[bot]` (GitHub App 6072326) | docker.lab | Opens PRs, pushes, replies to reviews. A user-level SessionStart hook (`~/.config/claude-thitar/`) points `gh`/`git` at the app for Claude sessions only |
| Hermes | `hermes-homelab-thitar[bot]` | lyra.lab (SSH into docker.lab as `hermes`) | PR reviewer; posts issue comments starting `Reviewed head: <sha>` |
| Graphify | `graphify-labs[bot]` | SaaS | PR reviewer on the first push only; inline comments |
| OpenCode | `thitar` (no own identity yet) | docker.lab | |

### Environment Variables

Full reference: [docs/OPERATIONS.md#environment-variables](../OPERATIONS.md#environment-variables). Highlights:

| Variable | Purpose |
|---|---|
| `SESSION_SECRET` | No default — backend fails fast at startup if unset and `NODE_ENV=production` |
| `APP_VERSION` | Must match `backend/package.json` version. Only used for Docker image tagging — not read by app code |
| `DATA_DIR` | Host path for the SQLite file (default: `/opt/app-data/chore-ganizer`) |
| `PUID` / `PGID` | Host UID/GID for bind mount file ownership (default: `1001`) |
| `RATE_LIMIT_MAX` | General rate limiter max requests/15min (default: `300`) |
| `AUTH_RATE_LIMIT_MAX` | Auth (login) rate limiter max requests/15min (default: `10`) |
| `NTFY_BASE_URL` | Base URL of an ntfy server; unset = push notifications silently disabled |
| `NOTIFY_TIMEZONE` | IANA timezone (default `Europe/Oslo`) used for overdue detection ("today") and the overdue-notification hour |
| `NOTIFY_OVERDUE_HOUR` | Local 24-hour `HH:MM` (default `08:00`) at/after which the overdue sweep fires its ntfy pushes |
| `BACKEND_PORT` | Backend port, used by frontend's nginx proxy config (default: `3010`) |
| `SMTP_HOST` (+ `SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM`) | Enables password-recovery email; all five set = enabled, unset = disabled |
| `FRONTEND_URL` | Public frontend URL used in password-reset email links (required when SMTP configured) |
| `VITE_API_URL` | Frontend API URL override (empty = relative/proxy) |
| `CORS_ORIGIN` | Frontend origin for CORS (default: `http://localhost:3002`) |

There is no `OVERDUE_PENALTY_*`, `SLOW_REQUEST_THRESHOLD_MS`, `COMPRESSION_ENABLED`, or `ERROR_WEBHOOK_*` in the current backend — those were pre-rewrite features that did not carry over into the v1-rewrite. Overdue-penalty configuration instead lives under `NOTIFY_TIMEZONE`/`NOTIFY_OVERDUE_HOUR` (v3.3.5); SMTP password recovery is configured via the `SMTP_*`/`FRONTEND_URL` vars above.

### Health & Observability

- `/api/health` — the **only** health endpoint. Runs `prisma.user.count()`; `200` if the DB responds, `503` if it throws.
- There is no `/api/health/live`, `/api/health/ready`, `/api/version` or `/api/metrics` endpoint in the current backend.
- **Deployed version and commit**: `curl -s localhost:3010/api/health | jq '.data | {version, commit}'` (backend). After a deploy from `main`, `commit` should equal `git rev-parse --short origin/main`; `-dirty` means the build had uncommitted changes, `unknown` means it was built without `./docker-compose.sh`. Frontend: `docker exec chore-ganizer-frontend cat /etc/chore-ganizer/VERSION /etc/chore-ganizer/COMMIT`.
- Logging is plain `console.log`/`console.warn` to stdout — no structured/JSON logging, no log file, no rotation config.

### API Response Envelope

```json
{ "success": true, "data": { ... }, "error": null }
```

### Testing

**Backend:**
- Unit tests: `npm test` (mocked Prisma via inline `jest.mock('../../config/prisma', ...)` per test file)
- **Real-DB integration suite mixed into the same `npm test` run** (no separate `test:unit`/`test:integration` split): `backend/src/__tests__/{assignments,recurring,templates,points,users}.test.ts` and `backend/src/routes/__tests__/auth.routes.test.ts` import the real `app` + `prisma` client and hit a live SQLite `dev.db` via `supertest` (seeded users `dad@home.local` etc.). Requires the bootstrap first: `DATABASE_URL="file:./dev.db" npx prisma db push` + `npm run prisma:seed` (see `AGENTS.md` → Testing Patterns)

**Frontend:**
- Tests: `npm test` (Vitest). `src/test/setup.ts` only wires up `jest-dom` + `cleanup()` — no shared `utils.tsx` mock-data-factory helper
- API calls mocked per-test via `vi.mock()`

**E2E:**
- Playwright tests in `e2e/`, run via `npm run test:e2e` from the repo root — this targets the frontend **dev server** (`e2e/playwright.config.ts`, `baseURL :5173`)
- `e2e/auth.setup.ts` logs in once per seeded user and saves `storageState`; specs replay it via `login()` in `e2e/helpers/auth.ts` rather than re-driving the login form (works around the auth rate limiter)
- **UAT against the Docker deployment (`:3002`) is a separate config**: `npm run test:e2e:uat` (added 2026-07-12), pinned to `--config e2e/playwright.uat.config.ts`. Never hand-type the `playwright test --config ...` invocation — a relative config path only resolves if your shell's cwd happens to already be `e2e/`; from the repo root it errors `does not exist`. See `docs/project_notes/bugs.md`'s 2026-07-12 UAT entry.

### Default Credentials (Dev Only)

- Parents: `dad@home.local`, `mom@home.local`
- Children: `alice@home.local`, `bob@home.local`
- Password: `password123`

### Domain Concepts

- **ChoreTemplate** — reusable chore definition (`title`, `points`, `category`), owned by its creating parent
- **ChoreAssignment** — one-off instance of a template assigned to a user
- **RecurringChore** — recurrence rule (`frequency`, `dayOfWeek`, `dayOfMonth`) assigned to one fixed user; round-robin/mixed rotation is a deferred, unimplemented feature
- **RecurringOccurrence** — a generated instance of a `RecurringChore` for a specific due date, generated lazily on read (`generateOccurrences()` in `assignment.service.ts`), not by a scheduled/cron background job
- **Chore statuses**: `PENDING`, `COMPLETED`, `PARTIALLY_COMPLETE`, `CANCELLED`
- **PointLog** — append-only ledger (not `PointTransaction`). `type` values: `EARNED`, `BONUS`, `ADJUSTMENT`, `RECURRING`, `REGULAR`, `REVERSED`, `PENALTY`
- **No pocket-money/currency conversion feature** — existed in pre-rewrite backend and was not carried over
- **Overdue chores** (v3.3.5): `ChoreAssignment`/`RecurringOccurrence` gain `cancelledAt`, `penaltyPoints`, `overdueNotifiedAt`; new `CANCELLED` status. Cancelling an overdue chore optionally writes a negative `PENALTY` `PointLog` (`amount: -penalty`, set on `penaltyPoints`); `lifetimePoints` cache is unaffected (only positive writes increment it). Rescheduling clears `overdueNotifiedAt` so the morning sweep can re-notify. API: `GET/POST /api/overdue` + `/cancel`, `/reschedule`, all PARENT-only.
- **Gamification** (v3.2.0):
  - `streakCount`/`streakComputedAt` — lazy weekly streak cache on User (re-syncs weekly)
  - `lifetimePoints`/`lifetimePointsSyncedAt` — lazy self-healing cache of `PointLog` total (backfill on first read, then incremented at positive write sites, never re-synced)
  - `UserBadge` table + `BADGE_CATALOG` in `gamification.service.ts` (8 badges total, never revoked)
- **Push Notifications** (v3.1.0, optional): `User.ntfyTopic` + `dueNotifiedAt`/`overdueNotifiedAt` dedup timestamps; POST to ntfy.sh API; graceful noop if `NTFY_BASE_URL` unset. Test instance: ntfy server `https://ntfy.thitar.ovh`, Dad's topic `chore-dad-1a54lu` (set via `PUT /api/users/me/ntfy-topic`). `assignment.create` sends `assignedMessage` on create; `notifyDueSoon` fires on assignments `getAll` (parent loads `/assignments`). **Overdue sweep** (v3.3.5): a 5-minute in-process `setInterval` in `server.ts` calls `notifyOverdue()`, pushing once per overdue chore (deduped via `overdueNotifiedAt`) to the assigned child + every parent at/after `NOTIFY_OVERDUE_HOUR` in `NOTIFY_TIMEZONE`.

### Frontend-Backend Parameter Mapping

| Frontend | Backend | File |
|---|---|---|
| `userId` | `assignedToId` | `frontend/src/api/assignments.api.ts` |
| `templateId` | `choreTemplateId` | `frontend/src/api/assignments.api.ts` |

Mapping happens in `frontend/src/api/` files, never in components or hooks. (`calendar.api.ts` uses plain `from`/`to` query params — no renaming needed there.)

### Monorepo Structure

```
chore-ganizer/
├── backend/     # Express.js + TypeScript
├── frontend/    # React + Vite
├── e2e/         # Playwright tests
├── docker-compose.yml
└── AGENTS.md    # AI agent instructions
```
