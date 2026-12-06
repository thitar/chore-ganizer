# AGENTS.md

Agent-specific gotchas and pointers. System design: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). Running, deploying, env vars, health checks: [docs/OPERATIONS.md](./docs/OPERATIONS.md).

## Before you open a PR

- **Version bump**: every PR that changes app behaviour bumps `APP_VERSION` — process and file map in [docs/VERSION_MAP.md](./docs/VERSION_MAP.md). If unsure of the number, ask the user.
- **Conventions**: `npm run check:conventions` (repo root; CI job `conventions`) enforces which files own `axios.create`, `invalidateQueries`, `PointLog` writes and timezone math, the CSRF cookie literal, and that code names in ARCHITECTURE/decisions/key_facts still exist. Its failure message names the fix.

## Running and testing

- Local dev: `cd backend && npm install && npm run dev` (:3010), `cd frontend && npm install && npm run dev` (:5173, proxies `/api` to the backend). Node version: `.nvmrc` (npm refuses unsupported versions).
- Before running or writing any test — backend Jest (needs a DB bootstrap first), frontend Vitest, or Playwright e2e — read [docs/TESTING.md](./docs/TESTING.md).
- PR review loop: `scripts/pr-loop.sh` (`wait`/`checks`/`findings`) prints only failing checks and bot findings. When told a PR is merged, run `scripts/pr-loop.sh merged <n>` **before** any cleanup (switching to `main`, deleting the branch); it refuses unless GitHub says `MERGED`.
- To try a change in a real browser, use the `run-isolated` skill (`scripts/uat/start.sh`): the Docker deployment already holds :3010 on this machine.

## Gotchas

- **`lifetimePoints` self-heals rather than migrating**: a `null` `lifetimePointsSyncedAt` triggers a one-time `pointLog.aggregate()` on next read; after that the Points ledger increments it in place. `prisma/seed.ts` relies on this (its `createMany` bypasses the ledger on purpose).
- **Two npm packages**, `backend/` and `frontend/`, with identical version numbers. The root `package.json` is only for Playwright tooling and scripts; its version is independent.
- **No API docs, by design** — routes plus Zod schemas are the contract (see ARCHITECTURE "Key Architectural Decisions").

## Project memory (`docs/project_notes/`)

- `decisions.md` — read before proposing an architectural change; if you conflict with an entry, say why.
- `bugs.md` — search when you hit an error; log new bugs with their fix.
- `key_facts.md` — ports, URLs, service accounts.
- `issues.md` — log completed work (date, one-line description, ticket/PR link).

## Agent skills

- Issue tracker: GitHub Issues, `thitar/chore-ganizer` — `docs/agents/issue-tracker.md`.
- Triage labels: `docs/agents/triage-labels.md`.
- Domain docs: one `CONTEXT.md` + `docs/adr/` — `docs/agents/domain.md`.
- Review standards: [CODING_STANDARDS.md](./CODING_STANDARDS.md).
