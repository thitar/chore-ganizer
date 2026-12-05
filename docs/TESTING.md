# Testing

## Backend (`backend/`, Jest)

Run with cwd `backend/` — `jest` from the repo root also collects the frontend Vitest files and Playwright specs and prints a wall of unrelated FAILs.

**Bootstrap once per clone/worktree** (this is exactly the `backend` job in `.github/workflows/quality.yml`):

```bash
npm install
DATABASE_URL="file:./dev.db" npx prisma db push
DATABASE_URL="file:./dev.db" npm run prisma:seed
DATABASE_URL="file:./dev.db" npm test
```

- `db push` creates/syncs `backend/prisma/dev.db` — SQLite paths resolve relative to `schema.prisma`, not cwd, so it does **not** land at `backend/dev.db` — and regenerates the Prisma client. `prisma:seed` creates the 4 seeded users (`backend/prisma/seed.ts`).
- `backend/.env` (gitignored) normally supplies `DATABASE_URL` for `npm run dev`; a fresh clone has none.
- Skipped bootstrap looks like: 6 suites fail, and a full run hangs past Jest's "Ran all test suites" line (`npx jest --forceExit` gets the prompt back). That hang is the missing DB, not a bug.

**Unit vs integration share one `npm test` run** (no `test:unit`/`test:integration` split):

- Unit tests mock Prisma inline per file: `jest.mock('../../config/prisma', () => ({ prisma: { ... } }))`. There is no shared `__mocks__`/`prismaMock`; copy the pattern from e.g. `src/__tests__/services/points.service.test.ts`.
- `src/__tests__/{assignments,recurring,templates,points,users}.test.ts` use the real `app` + real `prisma`, log in via `supertest` as seeded users (`dad@home.local`, `alice@home.local`, …) and read/write the DB in `beforeAll`.
- `src/routes/__tests__/auth.routes.test.ts` mocks `services/auth.service` but still passes the real `authenticate` middleware, which queries `prisma.user.findUnique` — it needs the DB too.
- `app.test.ts` is the one that runs without a DB: it never issues a request that reaches Prisma, and Prisma 5's client is lazy.

## Frontend (`frontend/`, Vitest)

`npm test` (`vitest run`). `src/test/setup.ts` only wires `jest-dom` matchers and `cleanup()`; there is no shared `utils.tsx`, mock-data factory or `renderWithRouter`. Mock API modules per test with `vi.mock()`. The one shared helper is `src/__tests__/helpers/canvasHarness.ts` for game canvases (fake 2D context, manual `requestAnimationFrame`); the loop contract itself is tested once in `useGameLoop.test.tsx`, so canvas tests cover only drawing and input. Typecheck with `npx tsc --noEmit` (app) and `npx tsc -p tsconfig.node.json --noEmit` (`vite.config.ts`) — but see `typecheck:isolated` below before trusting a local pass.

## E2E (`e2e/`, Playwright, repo root)

Specs use `.spec.ts` (unit tests use `.test.ts(x)`); run with `npm run test:e2e` from the repo root.

- Auth is the `setup` project (`e2e/auth.setup.ts`): it logs in once per seeded user and saves `storageState` to `e2e/.auth/*.json`. Specs call `login(page, user)` from `e2e/helpers/auth.ts` to replay it, because the auth rate limiter (`AUTH_RATE_LIMIT_MAX`, default 10 per 15 min — `docs/OPERATIONS.md#environment-variables`) 403s a suite's worth of real logins.
- Switch identity with another `login(page, otherUser)`. Calling `/api/auth/logout` destroys the shared server-side session for every other spec using that `storageState`.
- Playwright's `text=` engine does not union on a top-level comma: `page.locator('text=Foo, text=Bar')` matches nothing. Wait for either of two things with `locatorA.or(locatorB)` (`docs/project_notes/bugs.md`, 2026-08-08).

## Manual UAT in a real browser

`sh scripts/uat/start.sh` runs a throwaway seeded copy (backend :3110, Vite :5273) beside the Docker app on 3010; drive it with `scripts/uat/helpers.cjs`; stop with `scripts/uat/stop.sh`. The local `run-isolated` skill has the full recipe and gotchas.

## Static checks

- `npm run check:conventions` (repo root) — `scripts/check-conventions.sh`, CI job `conventions`. Enforces owner-file rules (`axios.create`, `invalidateQueries`, `PointLog` writes, timezone math in `services/local-time.ts`, the CSRF cookie literal) and that every backticked camelCase name in `docs/ARCHITECTURE.md`, `decisions.md` and `key_facts.md` still exists outside Markdown; each failure message names the fix.
- `npm run typecheck:isolated` (repo root) — typechecks both packages the way CI does. An in-place `tsc` walks up and borrows `@types`/packages from the root `node_modules` (Playwright) or any `node_modules` above the repo, so it can pass locally and fail in CI (PR #295: `process` in `vite.config.ts`). Run it after adding a dependency, a `types` entry, or Node globals.
- No ESLint/Prettier config exists in either package. Security scanning lives in `.github/workflows/security.yml`; tests, typecheck, build and Docker validation in `.github/workflows/quality.yml`.
