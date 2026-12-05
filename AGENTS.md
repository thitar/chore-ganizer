# AGENTS.md

This file provides guidance to agents when working with code in this repository. It covers only what's agent-specific: gotchas that would otherwise cause a regression, and the project's memory system. For system design, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). For running/deploying/troubleshooting, see [docs/OPERATIONS.md](./docs/OPERATIONS.md).

## Quick Reference

- Version bumps: [docs/OPERATIONS.md#version-bumps](./docs/OPERATIONS.md#version-bumps)
- Environment variables: [docs/OPERATIONS.md#environment-variables](./docs/OPERATIONS.md#environment-variables)
- Starting the app: [docs/OPERATIONS.md#starting-the-app](./docs/OPERATIONS.md#starting-the-app)
- Health checks: [docs/OPERATIONS.md#health-checks--monitoring](./docs/OPERATIONS.md#health-checks--monitoring)
- Stack, backend/frontend structure, auth flow, data model, key decisions: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)

### Version Bumps — Required With Every PR

**Every PR that changes app behavior must bump `APP_VERSION`.** If unsure what version to bump to, ask the user.

See [docs/VERSION_MAP.md](./docs/VERSION_MAP.md) for the full file map and process.

Local dev: `cd backend && npm install && npm run dev` (port 3010), `cd frontend && npm install && npm run dev` (port 5173, proxies `/api/*` to the backend). Requires Node.js 18+.

## Testing Patterns

- **Backend unit tests**: `jest.mock('../../config/prisma', () => ({ prisma: { ... } }))` inline per test file — there is no shared `__mocks__`/`prismaMock` helper. Look at an existing test file (e.g. `backend/src/__tests__/services/points.service.test.ts`) for the pattern before writing a new one.
- **Backend also has a real-DB integration suite mixed into the same `npm test` run — there is no separate `test:unit`/`test:integration` split.** `backend/src/__tests__/{assignments,recurring,templates,points,users}.test.ts` import the real `app` and real `prisma` client, log in via `supertest` against seeded users (`dad@home.local`, `alice@home.local`, etc. — see `backend/prisma/seed.ts`), and read/write the live DB in `beforeAll`. `backend/src/routes/__tests__/auth.routes.test.ts` mocks `services/auth.service` but still goes through the real `authenticate` middleware (`backend/src/middleware/auth.ts`), which queries `prisma.user.findUnique` directly — so it needs a working DB too, even though it looks fully mocked at a glance. `app.test.ts` is the one look-alike that's actually fine without a DB: it `require`s the real app but never issues a request that reaches Prisma, and Prisma 5's client is lazy (doesn't validate `DATABASE_URL` until the first query).
- **Bootstrap required before `npm test` will pass**, from `backend/` (running `jest`/`npx jest` from the repo root instead collects frontend Vitest files and Playwright specs too and prints a wall of unrelated FAILs — always run backend tests with cwd `backend/`):
  ```bash
  npm install
  DATABASE_URL="file:./dev.db" npx prisma db push
  DATABASE_URL="file:./dev.db" npm run prisma:seed
  DATABASE_URL="file:./dev.db" npm test
  ```
  `db push` creates/syncs `backend/prisma/dev.db` (SQLite path resolves relative to `schema.prisma`, not cwd — despite the `./dev.db` in the URL, it does **not** land at `backend/dev.db`) and regenerates the Prisma client; `prisma:seed` runs `prisma/seed.ts` to create the 4 seeded users the integration tests log in as. This is exactly what `.github/workflows/quality.yml` does for the `backend` CI job — it's not optional local-only setup.
  - **Without `DATABASE_URL` set and no seeded `dev.db`, this isn't just "6 suites fail"**: running the full suite (not a single file) leaves Jest hanging past its own "Ran all test suites" line instead of exiting — you need `npx jest --forceExit` to get a shell prompt back. Don't chase that hang as a bug; it means the DB bootstrap above wasn't run.
  - `DATABASE_URL` normally comes from `backend/.env` for local `npm run dev`, but that file is gitignored and not seeded by default — a fresh clone/worktree needs the commands above run explicitly at least once.
- **Frontend tests**: `npm test` (`vitest run`). `frontend/src/test/setup.ts` only wires up `jest-dom` matchers and `cleanup()` — there is no shared `utils.tsx` with mock data factories or a `renderWithRouter` helper. API calls are mocked per-test via `vi.mock()`.
- **E2E tests** (`e2e/`, root-level, Playwright): use `.spec.ts` suffix; run with `npm run test:e2e` from the repo root. Unit tests use `.test.ts`/`.test.tsx`. Auth is a `setup` project (`e2e/auth.setup.ts`) that logs in once per seeded user and saves `storageState` to `e2e/.auth/*.json`; specs call `login(page, user)` from `e2e/helpers/auth.ts` to replay that session instead of driving the login form again. This matters because the auth rate limiter (`AUTH_RATE_LIMIT_MAX`, default 10/15min — see `docs/OPERATIONS.md#environment-variables`) will otherwise 403 a full suite's worth of independent logins. **Don't call `/api/auth/logout` from a spec that uses a shared seeded-user session** — it destroys that session server-side for every other test still relying on the same `storageState`; switch identity with another `login(page, otherUser)` call instead, no logout needed first. **Playwright's `text=` selector engine does not union on a top-level comma** the way CSS selector lists do — `page.locator('text=Foo, text=Bar')` matches nothing, even if "Foo" is on the page (see `docs/project_notes/bugs.md`, 2026-08-08). To wait for either of two conditions, use `locatorA.or(locatorB)` instead.
- **No lint or format npm scripts** currently exist in either package (`npm run lint`/`npm run format` are not defined) — there's no ESLint or Prettier config checked in for either `backend/` or `frontend/`. If you add one, wire it into CI too, since neither workflow runs linting or formatting. `.github/workflows/security.yml` provides CodeQL/`npm audit`/Gitleaks/Semgrep/Trivy security scanning; `.github/workflows/quality.yml` provides PR unit-and-integration-test, typecheck, build, and Docker validation.

## Non-Obvious Conventions

### Frontend-Backend Parameter Mapping

Frontend uses simplified parameter names internally, mapped to backend API expectations in the `frontend/src/api/` layer:

| Frontend | Backend | File |
|----------|---------|------|
| `userId` | `assignedToId` | `frontend/src/api/assignments.api.ts` |
| `templateId` | `choreTemplateId` | `frontend/src/api/assignments.api.ts` |

**Rule:** Mapping always happens in `frontend/src/api/` files, never in components or hooks. Not every API module needs a mapping — `calendar.api.ts` passes `from`/`to` straight through unchanged.

- **Children accessing parent-only routes** see an explicit "403 Forbidden" message rendered by `ProtectedRoute` (`frontend/src/components/ProtectedRoute.tsx`) — this is not a silent redirect to the dashboard.
- **401 responses**: `frontend/src/api/auth.api.ts` catches a `401` and throws a typed `AuthError`; `useAuth` surfaces it via React Query's error state, and `ProtectedRoute` reacts by redirecting to `/login`. There is no custom DOM event involved.
- **CSRF cookie name must stay an inline string literal**: `backend/src/middleware/csrf.ts` sets `res.cookie('XSRF-TOKEN', ...)` with the literal instead of a `CSRF_COOKIE` const, because CodeQL's `js/missing-token-validation` check only resolves literal string arguments (no constant propagation) to recognize hand-rolled CSRF middleware. Don't "clean this up" by switching back to a const — it silently regresses CodeQL's security scan.
- **Every `frontend/src/api/*.ts` module must build its axios instance via `createApiClient()`** in `frontend/src/lib/apiClient.ts`, never `axios.create()` directly — instances created independently don't share interceptors with the CSRF-token-injecting one, so a raw `axios.create()` silently drops the `x-xsrf-token` header on every mutating request. (Root-caused in `docs/project_notes/bugs.md`, 2026-07-08 — this exact bug has happened before.)
- **Never call `queryClient.invalidateQueries` from a hook or page** — call `announce(queryClient, event)` from `frontend/src/lib/queryInvalidation.ts`, and add or edit the event's row in `INVALIDATIONS` there. That table is the single record of which queries each mutation makes stale; hand-listed keys are how the calendar went stale after completing a chore (#286).
- **The `lifetimePoints` cache on `User` self-heals, it doesn't get backfilled by a migration**: a `null` `lifetimePointsSyncedAt` means "never synced" and triggers a one-time `pointLog.aggregate()` on next read (`getLifetimePoints()` in `gamification.service.ts`). After that it's incremented in place, never recomputed from scratch. **All `PointLog` writes go through `withLedger()` in `backend/src/services/points.ledger.ts`**, which owns the increment (positive entries only) and fires `awardBadges` after commit. Never call `tx.pointLog.create` directly: you'd skip the cache increment and badge evaluation. The one exception is `prisma/seed.ts` (`createMany`), which relies on seeded users' null `lifetimePointsSyncedAt` triggering the self-heal.
- **CI/CD publishes Docker images, but there is no deployment pipeline** — `.github/workflows/security.yml` provides security scanning, `.github/workflows/quality.yml` provides PR unit-test, typecheck, build, and Docker validation, and `.github/workflows/publish.yml` publishes the `backend`/`frontend`/`backup` images to `ghcr.io/thitar/` (tagged `:<version>` and `:latest`) on every push to `main`. There is no automated deployment — deploying is a manual `docker compose up` step; see `docs/OPERATIONS.md#version-bumps`.

### Monorepo Structure

Two independent npm packages, `backend/` and `frontend/`, each producing its own Docker image (`ghcr.io/thitar/chore-ganizer-{backend,frontend}:VERSION`) — built locally and CI-published to `ghcr.io` on every push to `main` (see above). Both `package.json` files must carry identical version numbers — see [docs/OPERATIONS.md#version-bumps](./docs/OPERATIONS.md#version-bumps). The root `package.json` exists only for Playwright e2e tooling and has its own independent (currently out-of-sync) version field — not part of that contract.

### API Documentation (none — by design)

The v1-rewrite intentionally does **not** generate OpenAPI/Swagger docs. A solo developer who wrote the API doesn't need docs to remember it. The `backend/src/routes/*.ts` and `backend/src/schemas/*.ts` files (Zod schemas) are the authoritative contract.

If a future contributor wants API docs:
- The Zod schemas in `backend/src/schemas/*.ts` are the source of truth for request bodies. All routes that accept a request body run `validate(schema)` (`assignment`, `points`, `template`, `auth`, `users`, `recurring`). `occurrences.routes.ts` has no schema because its one route takes no body, only a URL param — the route handler is the only contract there.
- The TypeScript return types in service methods document the response shapes
- Run the dev server and curl endpoints; the Express middleware returns JSON `{success, data, error}` envelopes with descriptive error messages

Legacy references removed during the v1-rewrite (Phase 8) and not replaced: `docs/swagger.json`, `backend/src/swagger.config.ts`, `backend/scripts/generate-swagger.ts`, `SWAGGER_JSDOC_GUIDE.md`, the "Validate Swagger documentation" CI step.

## Project Memory System

This project maintains institutional knowledge in `docs/project_notes/` for consistency across sessions.

### Memory Files

- **bugs.md** — Bug log with dates, solutions, and prevention notes
- **decisions.md** — Architectural Decision Records (ADRs) with context and trade-offs
- **key_facts.md** — Project configuration, credentials, ports, important URLs
- **issues.md** — Work log with ticket IDs, descriptions, and URLs

### Memory-Aware Protocols

**Before proposing architectural changes:**
- Check `docs/project_notes/decisions.md` for existing decisions
- Verify the proposed approach doesn't conflict with past choices
- If it does conflict, acknowledge the existing decision and explain why a change is warranted

**When encountering errors or bugs:**
- Search `docs/project_notes/bugs.md` for similar issues
- Apply known solutions if found
- Document new bugs and solutions when resolved

**When looking up project configuration:**
- Check `docs/project_notes/key_facts.md` for ports, URLs, service accounts
- Prefer documented facts over assumptions

**When completing work on tickets:**
- Log completed work in `docs/project_notes/issues.md`
- Include date, brief description, and relevant context

**When user requests memory updates:**
- Update the appropriate memory file (bugs, decisions, key_facts, or issues)
- Follow the established format and style (bullet lists, dates, concise entries)

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for thitar/chore-ganizer. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at repo root. See `docs/agents/domain.md`.
