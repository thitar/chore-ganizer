# Changelog

All notable changes to the Chore-Ganizer project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.16.7] - 2026-12-07

### Changed
- Due-soon pushes ("due today") now come from the 5-minute notification sweep instead of from loading the assignment list. Each open chore due today in `NOTIFY_TIMEZONE` gets one push to its assignee at the first sweep at/after `NOTIFY_OVERDUE_HOUR` (default 08:00), whether or not anyone opens the app. "Today" is the local date in `NOTIFY_TIMEZONE`, not UTC (#305).
- `GET /api/assignments` no longer sends pushes or writes `dueNotifiedAt` (#305).

## [3.16.6] - 2026-12-06

### Added
- `GET /api/health` reports `version` (from `backend/package.json`) and `commit` (the git commit the image was built from), on both the healthy and the 503 response, so one `curl` shows what is deployed (#308).
- Both images record the build's git commit in `/etc/chore-ganizer/COMMIT` (`GIT_COMMIT` build arg). `./docker-compose.sh` passes `git rev-parse --short HEAD`, with `-dirty` for uncommitted changes, and the ghcr publish workflow passes the pushed commit. A bare `docker build` records `unknown` (#308).
- `scripts/pr-loop.sh merged <pr>` exits non-zero unless the PR is `MERGED`; agents run it before post-merge cleanup (#308).

## [3.16.5] - 2026-12-05

### Fixed
- Email validation on user creation could take seconds on a crafted address (polynomial regex backtracking, CodeQL `js/polynomial-redos`); the pattern is now linear and also rejects empty domain labels like `a@home..local` (#307).

### Changed
- One game catalogue: `GAME_DEFS` moves to `backend/src/services/games.catalog.ts`, and a backend test fails if its game ids differ from the frontend registry's or if a game's unlock badge isn't in `BADGE_CATALOG` (#288).
- `GET /api/games/me` entries carry `unlockLabel` (the unlock badge's name from `BADGE_CATALOG`); the frontend registry no longer keeps its own copy (#288).
- `POST /api/games/:gameId/scores` rejects an unknown game id with 400 (`VALIDATION_ERROR`) before reaching the service, instead of 404 (#288).
- `GamesPage.test.tsx` builds its cases from the registry, so adding a game needs no test edits (#288).

### Removed
- Pong-era back-compat: the legacy `POST /api/games/pong/scores` route, the lowercase game-id aliases in `GET /api/games/me`, the frontend's lowercase fallback, the unused `Pong*` type aliases and `getGameEntry` (#288).

## [3.16.4] - 2026-12-05

### Fixed
- On daylight-saving change days, the overdue list's "start of today" cutoff was an hour off (it used the UTC offset at the current time instead of at local midnight), so chores due in that hour were wrongly included or left out (#304).

### Changed
- Push notifications: every message formatter returns one typed message that `sendNtfy(topic, message)` takes whole; pass-through wrappers removed; timezone helpers moved to `services/local-time.ts` (#289).

## [3.16.3] - 2026-12-05

### Fixed
- After a game ended, the Games page showed two Restart buttons (the game's own "Restart <game>" and a second "Restart" in the score panel). Only the game's button remains (#287).

### Changed
- The five game canvases share one game loop (`useGameLoop`) and one canvas + Restart frame (`GameCanvas`) instead of five copies; canvas tests share one harness, and Snake now has a canvas test (#287).

## [3.16.2] - 2026-12-05

### Changed
- Backend Docker image moves from `node:22-alpine3.18` (frozen at Node 22.2.0 on an end-of-life Alpine) to `node:22-alpine` (current Node 22 LTS on current Alpine). The image now installs `openssl` so Prisma picks its OpenSSL 3 engine, and `schema.prisma` lists `linux-musl-openssl-3.0.x` in `binaryTargets` (without both, the container crashed on start looking for `libssl.so.1.1`).
- `backend/package.json` `engines.node` tightened to `^20.19.0 || >=22.12.0`, matching the root and frontend.

## [3.16.1] - 2026-12-05

### Fixed
- The calendar showed stale chore status after completing, uncompleting, creating, editing, deleting or rescheduling a chore, or creating/deleting a recurring chore: only overdue-cancel refreshed it (#286). Uncompleting a chore now also refreshes the overdue list and game unlocks; editing a template or changing your colour refreshes every chore view that shows them.

### Changed
- New `frontend/src/lib/queryInvalidation.ts` maps each domain event (`choreCompleted`, `choreReverted`, `choreRescheduled`, …) to the React Query keys it makes stale. Hooks and pages call `announce(queryClient, event)` instead of listing keys by hand.

## [3.16.0] - 2026-12-04

### Changed
- New Chore Instance module (`backend/src/services/chore-instance.ts`) is the one place that handles both chore tables (`ChoreAssignment` = REGULAR, `RecurringOccurrence` = RECURRING). Completion, uncompletion, overdue cancel/reschedule, due/overdue notification stamps and the nudge cooldown now go through it; the assignment, recurring, overdue, overdue-notification and nudge services no longer branch on chore type (#285). Uncomplete and reschedule stay REGULAR-only on purpose.
- Complete, uncomplete, cancel and reschedule responses now return the same chore-instance shape as the assignment and overdue lists (`dueDate` as `YYYY-MM-DD`, plus `cancelledAt`/`penaltyPoints`/`overdueNotifiedAt`), for both chore types.

### Fixed
- Two simultaneous "complete" requests for the same chore could both succeed and award its points twice (and two "uncomplete" requests could reverse them twice). Completion and uncompletion now use a status-guarded write inside the points transaction, so the second request gets a 409.
- The due-today and overdue push sweeps sent a notification even when a concurrent sweep had already claimed it, so two overlapping page loads could double-notify. Only the sweep that wins the claim now sends.
- `e2e/overdue.spec.ts` could click the dashboard's "Assign Chore" button while the Assignments page was still rendering, failing intermittently; it now waits for the page.

## [3.15.1] - 2026-12-01

### Fixed
- A positive parent point adjustment that crosses 100/500 lifetime points now awards the points badge (and its game unlock) immediately, instead of waiting for the child's next chore completion (#284).

### Changed
- New Points ledger module (`backend/src/services/points.ledger.ts`): the only writer of `PointLog`. It owns the ADR-006 `lifetimePoints` increment and post-commit badge evaluation, replacing hand-copied logic in the assignment, recurring, points and overdue services.

## [3.15.0] - 2026-09-20

### Changed
- Flappy Bird pixel-art visual polish (design: `docs/superpowers/specs/2026-09-20-flappy-bird-visual-polish-design.md`), a pure rendering-layer pass confined to `frontend/src/games/FlappyBirdCanvas.tsx` — no changes to the engine (`flappyBird.ts`), gameplay, or collision logic:
  - **Bird sprite.** Replaced the flat yellow square with a hand-drawn pixel-art bitmap (body, wing, eye, beak), a 2-frame wing-flap animation, and a velocity-based tilt (rotated around the bird's center from `bird.vy`, clamped -25°/climbing to +90°/diving) for the classic Flappy Bird look.
  - **Pipes.** Added a distinct darker-green cap/lip at each pipe's gap-facing end plus a lighter vertical shading stripe, replacing the flat single-color rectangles.
  - **Background.** Added static cloud silhouettes, a hill/skyline silhouette, and a visible ground strip at the bottom edge (previously an invisible collision boundary only, still cosmetic — collision logic unchanged).

## [3.14.0] - 2026-09-20

### Changed
- Breakout overhaul (design: `docs/superpowers/specs/2026-09-20-breakout-overhaul-design.md`):
  - **`ball` → `balls: BreakoutBall[]`.** The engine now resolves every ball's movement/bounces/brick-collisions independently each frame against a shared `bricks` array — the architecture multiball needs.
  - **Lives.** 3 starting lives (`STARTING_LIVES`); a life is lost only once *every* ball has dropped past the paddle in the same tick, not on the first ball to drop. The game ends at 0 lives.
  - **Infinite level ramp**, replacing "clear the board = game over": clearing every brick advances `level` and spawns a harder layout (more rows up to a cap, some 2-hit "tough" bricks from level 3 on via `Brick.hits` replacing `Brick.alive`, faster ball) plus a level-clear score bonus. The now-dead `BreakoutGame.cleared` field and its `Cleared!` overlay are removed.
  - **Power-up capsules.** Destroying a brick has a random chance to drop a falling capsule; the paddle catching it applies **WIDEN** (temporarily wider paddle, refreshes rather than stacks on repeat catches) or **MULTIBALL** (clones every ball in play into two more, capped at `MAX_BALLS`). `movePaddle`'s clamp/centering now reads the paddle's current width instead of the `PADDLE_WIDTH` constant, so a widened paddle stays on-field and centered on the pointer.
  - Rendering reads level-up/life-lost events directly off engine-returned fields (`leveledUp`, `lifeLost`) rather than the canvas diffing frames to infer them, applying the lesson from the Space Invaders overhaul's code review.

## [3.13.0] - 2026-09-20

### Changed
- Space Invaders overhaul (design: `docs/superpowers/specs/2026-09-20-space-invaders-overhaul-design.md`):
  - **Mobile controls fixed.** Manual tap-to-fire is gone — `frontend/src/games/spaceInvaders.ts` now auto-fires the player's bullet on a cooldown (`AUTO_FIRE_INTERVAL_SECONDS`) whenever none is in flight, so the canvas only needs drag-to-move. This was previously unplayable on touchscreens because firing required a tap gesture on the same pointer used to drag-steer.
  - **Levels replace "cleared = game over."** Clearing a wave now advances `level` and spawns a harder one (more rows up to a cap, faster enemies, shorter enemy fire interval, more simultaneous shooters per volley — see `enemyRowsForLevel`/`enemySpeedForLevel`/`enemyFireIntervalForLevel`/`enemyVolleyForLevel`) instead of ending the run; a run now only ends on a ship hit or an enemy reaching the ship's row. A level-clear bonus (`+10 × level`) is added to score. This is also what keeps the game from getting trivially easy now that firing is automatic.
  - Retuned base difficulty (`ENEMY_BASE_SPEED` 30→22, `ENEMY_SPEED_PER_KILL` 4→2, `ENEMY_DROP_DISTANCE` 20→12) so a single wave no longer feels like it accelerates out of control late-game.
  - Pixel-art sprite pass in `SpaceInvadersCanvas.tsx`: two-frame animated invader bitmaps (two variants by row), a proper ship silhouette, a starfield background, and a cosmetic explosion flash on enemy death and "Level up!" flash on wave clear — all drawn via scaled `fillRect`, no image assets.
  - Bigger play area on mobile: `GamesPage.tsx`'s game-card canvas wrapper now uses `px-2 sm:px-6` instead of a flat `p-6`, recovering horizontal space on phone screens for every game in `GAME_REGISTRY`, not just Space Invaders.

## [3.12.1] - 2026-09-19

### Fixed
- Frontend's displayed `appVersion` (`window.APP_CONFIG.appVersion`, generated by `frontend/docker-entrypoint.sh`) no longer depends on `.env`'s `APP_VERSION` being manually kept in sync. It's now baked into the image from `frontend/package.json` at `docker build` time (`frontend/Dockerfile` writes `/etc/chore-ganizer/VERSION`), so a plain local `docker compose up --build -d` always shows the correct version with no separate `.env` sync step. Root cause: the old design injected the version from `.env` at container *start*, which silently drifted from what was actually built whenever `.env` wasn't hand-edited or `./docker-compose.sh` wasn't used.

## [3.12.0] - 2026-09-18

### Added
- Flappy Bird games-reward: 5th and final arcade game, unlocked by the existing `hundred-points` badge (100 lifetime points) — the only games unlock so far gated on points rather than a chores-completed count. Backend: `FLAPPY_BIRD: { unlockBadge: 'hundred-points' }` added to `GAME_DEFS` in `backend/src/services/games.service.ts` — no new routes/schemas needed.
- Pure deterministic engine `frontend/src/games/flappyBird.ts` (`createFlappyBirdGame`/`advanceFlappyBirdGame`/`flap` — 800x500 field, a gravity-driven bird with a single flap impulse, scrolling pipe pairs with a fixed gap that spawn on a timer and despawn offscreen, score += 1 per pipe passed, single life, ends the run on a pipe/ground/ceiling collision) and `frontend/src/games/FlappyBirdCanvas.tsx` (canvas + `requestAnimationFrame` loop mirroring the other games, a single tap anywhere on the canvas triggers one flap via pointer + touch fallback handlers).
- Registered `FLAPPY_BIRD` in `frontend/src/games/registry.ts` (`unlockLabel: '100 Points'`); `GamesPage` now renders all 5 game cards with no page-level changes (data-driven registry) — completes the "up to 5 games" intent.
- Tests: `flappyBird.test.ts` and `FlappyBirdCanvas.test.tsx` (mirroring the Space Invaders suites), `GamesPage` registry/leaderboard/submit coverage extended to Flappy Bird, backend `games.service` tests extended for the 5th game.

## [3.11.0] - 2026-09-17

### Added
- Space Invaders games-reward: 4th arcade game, unlocked by the existing `fifty-chores` badge (50 completed chores). Backend: `SPACE_INVADERS: { unlockBadge: 'fifty-chores' }` added to `GAME_DEFS` in `backend/src/services/games.service.ts` — no new routes/schemas needed, the existing generic `/api/games/me` and `/api/games/:gameId/scores` cover it.
- Pure deterministic engine `frontend/src/games/spaceInvaders.ts` (`createSpaceInvadersGame`/`advanceSpaceInvadersGame`/`moveShip`/`fireShot` — 800x500 field, 4x8 enemy grid that speeds up as fewer enemies remain and drops + reverses direction at the horizontal edges, a single active player bullet, periodic random enemy fire, single life, ends the run whether the ship is hit, an enemy reaches the ship's line, or every enemy is cleared) and `frontend/src/games/SpaceInvadersCanvas.tsx` (canvas + `requestAnimationFrame` loop mirroring `BreakoutCanvas`, pointer/touch drag-to-move plus tap-to-fire — a gesture that stays within a small radius fires, anything that drifts further just steers).
- Registered `SPACE_INVADERS` in `frontend/src/games/registry.ts` (`unlockLabel: '50 Chores'`); `GamesPage` now renders 4 game cards with no page-level changes (data-driven registry).
- Tests: `spaceInvaders.test.ts` and `SpaceInvadersCanvas.test.tsx` (mirroring the Breakout suites), `GamesPage` registry/leaderboard/submit coverage extended to Space Invaders, backend `games.service` tests extended for the 4th game (registry-driven `toEqual` shapes + per-game leaderboard query assertions).

## [3.10.0] - 2026-09-17

### Added
- Breakout games-reward: 3rd arcade game, unlocked by the existing `thirty-chores` badge (30 completed chores). Backend: `BREAKOUT: { unlockBadge: 'thirty-chores' }` added to `GAME_DEFS` in `backend/src/services/games.service.ts` — no new routes/schemas needed, the existing generic `/api/games/me` and `/api/games/:gameId/scores` cover it.
- Pure deterministic engine `frontend/src/games/breakout.ts` (`createBreakoutGame`/`advanceBreakoutGame`/`movePaddle` — 800x500 field, 5x10 brick grid, paddle/wall/brick collision with AABB axis resolution gated on the ball's approach direction, an angled serve so the initial vertical shot can't drill through a column undeflected, single life, ends the run and reports the final score whether the ball passes the paddle or the last brick clears) and `frontend/src/games/BreakoutCanvas.tsx` (canvas + `requestAnimationFrame` loop mirroring `PongCanvas`, pointer-drag paddle control, no keyboard).
- Registered `BREAKOUT` in `frontend/src/games/registry.ts` (`unlockLabel: '30 Chores'`); `GamesPage` now renders 3 game cards with no page-level changes (data-driven registry).
- Tests: `breakout.test.ts` and `BreakoutCanvas.test.tsx` (mirroring the Pong suites), `GamesPage` registry/leaderboard/submit coverage extended to Breakout, backend `games.service` tests extended for the 3rd game (registry-driven `toEqual` shapes + per-game leaderboard query assertions).

## [3.9.0] - 2026-09-17

### Added
- `GET /api/points/stats?from=&to=` — per-child earned points over an arbitrary date range, generalizing the fixed-current-week `GET /api/points/weekly` seed (which is unchanged and still used on the dashboard's "Pts this week" tile). Parent-only, same as `/weekly`. Defaults to the current week when no range is given.
- `PointsStats` card on the parent dashboard with This week / This month / Last 30 days period presets, backed by the new endpoint.

## [3.8.0] - 2026-09-17

### Added
- ntfy push notifications now include an absolute `Click` URL (`FRONTEND_URL` + the existing relative path from `notification.formatters.ts`, e.g. `/chores/42`), so tapping a notification opens the chore directly instead of just opening the app. Startup now warns once (`backend/src/app.ts`) if ntfy is configured but `FRONTEND_URL` is unset, mirroring the existing SMTP+`FRONTEND_URL` warning. When `FRONTEND_URL` is unset, the `Click` header is omitted entirely rather than sending a broken relative URL.

## [3.7.0] - 2026-08-31

### Added
- Snake games-reward: pure deterministic engine `frontend/src/games/snake.ts` (`createSnakeGame`/`steerSnake`/`advanceSnakeGame`/`stepSnake` — 20×20 grid, 0.12s tick, apple grow, wall/self collision with tail-vacate, immutable) and `frontend/src/games/SnakeCanvas.tsx` (400×400 canvas, `requestAnimationFrame` loop mirroring `PongCanvas`, swipe 4-direction 20px threshold via pointer+touch, `onGameOver`/`runId`, no keyboard — mobile-first).
- Generalized `GamesPage` rendering one `<GameCard>` per `GAME_REGISTRY` entry (data-driven, no new nav). Each card shows locked state (`Earn the 20 Chores badge to unlock Snake` / `10 Chores` for Pong), personal best, instructions, launch/canvas, and per-game leaderboard. Leaderboard hidden before first child unlock and for parents; `Snake` leaderboard visible only after `twenty-chores` unlock.
- Frontend tests: `snake.test.ts` deterministic unit coverage (movement, apple eat/grow, wall collision, self collision with tail-vacate, restart, game-over, delta accumulation); `GamesPage` registry tests + `games.api`/`useGames` per-game record shape tests via `createApiClient()`. (Backend `games.service` registry-driven tests for `PONG`+`SNAKE` were already added in 3.6.0.)

### Fixed
- Games navigation (desktop `TopNav` and mobile `BottomTabBar`) showed the Games entry only when Pong was unlocked, so a child who had earned `twenty-chores` (Snake) but not `ten-chores` (Pong) had a playable Snake card yet no way to reach `/games`. Both navs now show Games when any game is unlocked (`hasUnlockedGame()`), with Snake-only navigation coverage in the nav tests.

## [3.6.0] - 2026-08-30

### Added
- Generalized games registry: `GAME_DEFS` with `PONG` (`ten-chores`) and `SNAKE` (`twenty-chores`), generic `getGames`/`recordScore(gameId, …)` and `POST /api/games/:gameId/scores` (keeps legacy `POST /api/games/pong/scores` for backward-compat). `GET /api/games/me` now returns a per-game record map keyed by `gameId` (`PONG`/`SNAKE`) plus lowercase `pong`/`snake` aliases for shipped clients. No DB migration.
- New badges `twenty-chores` (20 chores, unlocks Snake) and `thirty-chores` (30 chores, reserves Breakout) in `BADGE_CATALOG`/`BADGE_RULES`; `BadgeGrid` renders them automatically.

## [3.5.2] - 2026-08-26

### Fixed
- A chore cancelled from the Overdue page still showed as "Pending" on the calendar: the calendar only handled the `COMPLETED` status, so `CANCELLED` rows rendered identically to pending ones in both the day-cell pills and the day-detail dialog. Cancelled chores are now dimmed and struck through, the dialog shows a "Cancelled" badge, and cancelling a chore invalidates the calendar query so it refetches.
- `generateOccurrences` could 500 with a unique-constraint violation when two calendar/assignment loads ran concurrently (a TOCTOU race: both computed the same missing occurrence dates and one `createMany` hit the `@@unique([recurringChoreId, dueDate])` index). Occurrence generation is now serialized, and the backend integration suite runs with a single jest worker so the shared test DB can't race across workers.
- `StatusBadge` mislabeled `PARTIALLY_COMPLETE` chores as "Completed" (no branch for the status, so it fell through to the Completed label). The badge now renders "Partially Complete" and the calendar dims partially-complete pills.
- The frontend test suite emitted a jsdom `AggregateError` on every run: `scaffold.test.tsx` mocked `auth.api` but left `getAuthStatus` as the real function, which fired a network call from the login page. It is now mocked.

## [3.5.1] - 2026-08-26

### Fixed
- Parents could not mark a child's chore (regular assignment or recurring occurrence) as complete: the backend completion endpoints rejected anyone who wasn't the assignee with a 403, even though the parent UI (and `/my-chores`, which parents can reach) exposes a "Mark Complete" button for every pending chore. Completion now allows `PARENT`-role users to complete any chore, crediting the assignee's points as before, and a "Mark Complete" action was added to the parent dashboard's Needs-action list and the Overdue page.

## [3.5.0] - 2026-08-11

### Added
- Parent dashboard: status strip (overdue / due today / week done / points this week), "Needs action" list, latest-win feed.
- Nudge: parents can push a gentle-reminder notification to a child for a pending chore (15-min cooldown).
- `GET /api/points/weekly` parent endpoint.

## [3.4.1] - 2026-08-11

### Fixed
- Favicon served as 403 (no tab icon) in the frontend container: the built image shipped `favicon.svg` at mode `0640` root-owned, which the unprivileged nginx worker couldn't read. The Dockerfile runtime stage now runs `chmod -R a+rX /usr/share/nginx/html` so every static asset is world-readable regardless of the build context's umask

## [3.4.0] - 2026-08-09

### Added
- Sessions are now persisted in the main SQLite database (`PrismaSessionStore` + new `Session` table) instead of `express-session`'s in-memory store — logins survive backend restarts/redeploys, and sessions are included in the existing DB backups

### Changed
- Default session lifetime raised from 7 to 30 days (`SESSION_MAX_AGE`)

## [3.3.12] - 2026-08-08

### Added
- Chore template descriptions now show on the dashboard's Upcoming Chores list and in the calendar's day-detail dialog, so children can see what each chore entails

## [3.3.11] - 2026-08-04

### Changed
- Bumped `react` and `react-dom` from 18.2.0 to 19.2.8, and `@types/react`/`@types/react-dom` to match, in frontend

## [3.3.10] - 2026-08-03

### Changed
- Bumped `@vitejs/plugin-react` (devDependency) from 4.7.0 to 6.0.5 in frontend
- Bumped `vite` from ^6.4.3 to ^8.2.0, required as a peer dependency of the plugin bump above

## [3.3.9] - 2026-08-03

### Changed
- Bumped `typescript` (devDependency) from 5.9.3 to 7.0.2 in frontend
- Added `vite/client` to `tsconfig.json`'s `types`, required for TS 7's stricter side-effect-import resolution (CSS/font imports in `main.tsx`)

## [3.3.8] - 2026-08-03

### Changed
- Bumped frontend Docker base image from `nginx:1.25-alpine` to `nginx:1.31-alpine`

## [3.3.7] - 2026-08-03

### Changed
- Bumped backend Docker base image from `node:20-alpine3.18` to `node:22-alpine3.18`

## [3.3.6] - 2026-08-03

### Changed
- Bumped `lucide-react` from 0.577.0 to 1.28.0 (frontend)

## [3.3.5] - 2026-08-02

### Added
- Overdue Chores page (parent-only) listing every overdue one-off and recurring chore.
- Cancel an overdue chore with an optional points penalty (defaulted to the chore's point value, 0 to waive), recorded as a `PENALTY` ledger entry and a `CANCELLED` status with the cancellation preserved in history.
- Reschedule a one-off overdue chore's due date (recurring occurrences are not reschedulable).
- Overdue push notifications to the assigned child and all parents, delivered by a 5-minute in-process sweep at/after 08:00 in `NOTIFY_TIMEZONE` (default Europe/Oslo) on the day after the due date, deduped per chore.

## [3.3.4] - 2026-08-02

### Fixed
- Restored overdue and historical chores in non-calendar chore views.
- Restored calendar date detail so every chore for a selected day, including completed chores, is visible.

## [3.3.3] - 2026-08-01

### Added
- "Assign Chore" quick action on the parent dashboard — a full-width button below the greeting opens a modal to assign a chore without navigating to the Assignments page
- Reusable `Modal` UI primitive built on the native `<dialog>` element

### Fixed
- The assignment edit form's template selector is now read-only, since `PUT /api/assignments/:id` never applied template changes made there

## [3.3.2] - 2026-08-01

### Changed
- Pong is harder to beat: opponent paddle speed increased, rally ball speed now ramps up on every return (capped, resets on score), and paddle hits now angle the ball based on where they land instead of always bouncing straight
- Pong opponent now aims its returns with slight variation instead of always centering the ball, so it isn't always a flat wall

## [3.3.0] - 2026-07-30

### Added
- Unlockable Pong rewards: children unlock the game after earning the 10 Chores badge, while parents always have private access
- Child-only Pong leaderboard and personal-best score tracking
- Pointer-controlled Pong play with no pause control; scores do not affect points, levels, or badges

## [3.3.1] - 2026-07-31

### Fixed
- Reduced Pong's opponent paddle speed so a player who tracks the ball can win rallies and record nonzero scores

## [3.2.5] - 2026-07-22

### Added
- "Send test notification" button on the Profile page (own topic and, for parents, each family member's topic) to verify ntfy delivery without waiting for a real chore event

### Fixed
- `NTFY_BASE_URL` missing a `http://`/`https://` scheme (e.g. `ntfy.thitar.ovh` instead of `https://ntfy.thitar.ovh`) now fails loudly with a startup error and disables notifications cleanly, instead of silently failing every send with an unhelpful "Failed to parse URL" warning per notification

## [3.2.4] - 2026-07-21

### Added
- Startup warning when FRONTEND_URL is missing or misconfigured relative to SMTP

## [3.2.3] - 2026-07-21

### Fixed
- Stale UI on mobile devices that don't hard-refresh — added explicit `Cache-Control: no-cache` for `index.html` (SPA entry point) so browsers always revalidate after deploy

## [3.2.2] - 2026-07-20

### Added
- Startup warning when SMTP is not configured (logs once at server start)
- Request-level logs for password recovery: warns when SMTP or FRONTEND_URL missing, confirms when email is sent
- Version bump instructions in `AGENTS.md` with file map — required with every PR

### Changed
- Updated upgrade instructions in `OPERATIONS.md` to distinguish source builds from registry pulls
- Added env var diff command to `OPERATIONS.md` for checking new/removed variables after upgrades

## [3.2.1] - 2026-07-20

> Retroactive documentation of PRs #147–#158. This version was never deployed separately — the repo jumped from 3.2.0 directly to 3.2.2.

### Added
- Email-based password recovery flow (forgot/reset password via SMTP/Gmail) — PR #158
- Confirm password field on user creation form to prevent typo-locked accounts — PR #157
- `lifetimePoints` cache on `User` model with lazy self-healing backfill, matching the existing streak cache pattern — PR #150
- Production deployment config: scheduled SQLite backups, proxy header preservation, first-parent bootstrap replacing demo seeding — PR #154
- Comprehensive docs rewrite: `ARCHITECTURE.md`, `OPERATIONS.md`, updated `README.md`, `AGENTS.md`, `CHANGELOG.md` — PR #149
- E2E test suite refreshed for M1/M2 (from 6/53 passing to 71/71), shared auth setup to avoid rate-limit exhaustion — PR #151
- Manual UAT checklist (`docs/UAT-CHECKLIST.md`) — PR #151

### Fixed
- config.js permissions: nginx user couldn't read it (403 Forbidden) — added `chmod 644` after entrypoint writes it — PR #156
- Frontend Docker build missing `public/` directory (favicon 404s) — PR #155
- `notifyChoreCompleted` wired into both completion paths (assignment + recurring) so parents get push notifications on chore completion — PR #152
- Zod validation added to `auth`, `users`, and `recurring` route modules (was the only gap in validation coverage) — PR #152
- `helmet`, `cors`, and `express-rate-limit` accidentally omitted during v1-rewrite — now wired up with security headers, CORS credentials, and rate limiting (300/15min general, 10/15min login) — PR #149
- PR #146 follow-up items and self-review findings across three independent review passes — PR #147

### Changed
- Repository cleanup: removed `backend-v1-archive/`, `frontend-v1-archive/`, dead scaffolds, and pre-GSD debris — PR #148

## [3.2.0] - 2026-07-09

"Teen Appeal Redesign" — shipped as two milestones, M1 (frontend) then M2 (backend), via PRs #142 and #146.

### Added
- Dark-only design system with new UI primitives and motion components (M1)
- `TopNav`/`BottomTabBar`/`AppShell` layout, all 10 pages restyled; legacy `NavBar` removed (M1)
- Family leaderboard endpoint (`GET /api/points/leaderboard`) and UI, visible to all authenticated roles (M1)
- Weekly streaks (lazily computed, cached on `User`), levels computed from lifetime `EARNED`+`BONUS` points across 10 thresholds, an 8-badge catalog with `UserBadge` table and fire-and-forget ntfy award on chore completion (M2)
- Level-up and badge-earned toast notifications with confetti (M2)
- CSRF protection (double-submit cookie middleware) — added as a CodeQL-driven security fix alongside M2, not part of the original M2 scope

### Fixed
- Various PR #146 follow-up items and self-review findings across three independent review passes

## [3.1.0] - 2026-07-04

"Notifications (ntfy.sh)" milestone.

### Added
- ntfy.sh push notification integration: transport service, message formatters, Prisma schema migration for notification state
- Per-user `ntfyTopic` profile setting (`PUT /api/users/me/ntfy-topic`), Zod-validated as a 12–64 char token
- Chore-assigned notification trigger, fired on `assignment.service.create`
- Lazy "due-soon" notification sweep, piggybacked on the existing assignment-listing query (no cron job)

### Fixed
- Test spy isolation leak from `jest.resetModules()` polluting shared module state across tests
- Due-date timezone mismatch — construct due dates in UTC to avoid off-by-one-day comparisons
- Duplicate-notification race on due-soon sweep — resolved via optimistic write
- `AbortController`-based fetch timeout instead of `AbortSignal.timeout()` for Node 18 compatibility

## [3.0.0] - 2026-06-29

The "v1-rewrite" (Simplified Rebuild) milestone — a full rewrite of both `backend/` and `frontend/`, replacing the pre-rewrite codebase in place (preserved for reference as `backend-v1-archive/`/`frontend-v1-archive/` until the 2026-07-10 repo cleanup removed them; git tag `v2.1.9` marks the last pre-rewrite commit).

Two untagged milestones shipped on the old codebase before this rewrite began: **v2.1.10** (Codebase Remediation) and **v2.2.0** (Admin Dashboard) — see `.planning/milestones/v2.1.10-ROADMAP.md` and `MILESTONES.md` for their history. Notable changes from that period, folded into this rewrite's baseline:
- User color customization with auto-save notification settings
- Rate limit admin visibility UI, general API rate limit raised from 100 to 300 req/15min
- Configurable `BACKEND_PORT` and bind-mount `PUID`/`PGID` for host ownership matching
- SQLite session store removed after it caused crashes on Node 25 (sessions now use `express-session`'s in-memory store — see `docs/ARCHITECTURE.md`'s Auth Flow section for the current tradeoff)
- `@swagger` JSDoc generation tooling added, then removed again in this rewrite's Phase 8 (see `AGENTS.md`'s "API Documentation" section)

### Added
- Rewritten backend: Express + TypeScript + Prisma + SQLite, thin routes calling services directly (no controller layer)
- Rewritten frontend: React + TypeScript + Vite + Tailwind, TanStack Query for server state

### Changed
- Points model simplified: dropped the old `PointTransaction`-based banking/pocket-money system for a lightweight append-only `PointLog`
- Recurring chore occurrences generated lazily on demand instead of via a cron job
- Recurring chore assignment is fixed-only for now; round-robin/mixed rotation deferred (tracked in `.planning/STATE.md` Deferred Items)

### Removed
- Pocket money / currency conversion feature
- Overdue penalty auto-deduction feature
- Account lockout after failed login attempts

## [2.1.9] - 2026-03-19

### Added
- P-405: Toggle active/deactivate recurring chores - new `PATCH /api/recurring-chores/:id/toggle-active` endpoint
- P-410: Last day of month recurrence rule support - `dayOfMonth: -1` generates occurrences on the last day of each month
- P-407: Parents can complete/skip any occurrence, not just assigned ones

### Changed
- Synchronized version numbers across all files to 2.1.9
- Updated swagger.json with new toggle-active endpoint documentation

### Fixed
- Fixed duplicate JSDoc comment in recurring-chores controller

## [2.1.8] - 2026-03-11

### Added
- ErrorDisplay component for consistent error handling across the frontend

### Changed
- Synchronized version numbers across all files to 2.1.8
- Improved auth session handling for better reliability

### Fixed
- Fixed lockout mechanism that could incorrectly track failed attempts

## [2.1.7] - 2026-03-05

### Changed
- Synchronized version numbers across all files to 2.1.7

## [2.1.6] - 2026-03-05

### Fixed
- Fixed critical `ERR_HTTP_HEADERS_SENT` error in requestTimer middleware that caused server crashes during E2E testing - the middleware was attempting to set response headers after the response had already been sent

## [2.1.5] - 2026-03-04

### Security
- Moved Prometheus metrics endpoint from `/api/metrics` to `/metrics` to exclude it from API rate limiting
- Added IP-based access restriction to metrics endpoint (localhost/local network only)
- Simplified frontend Dockerfile nginx user configuration

### Changed
- Updated Trivy GitHub Action to pinned version 0.51.0 for better reproducibility
- Synchronized frontend version with backend (2.1.5)

### Fixed
- Fixed Docker build failure in CI/CD by adding build steps (Node.js setup, npm install, Prisma generate, npm build) before Docker build-push action in the workflow
- Removed `dist` from .dockerignore in both backend and frontend to allow copying built artifacts to Docker images

## [2.1.4] - 2026-03-03

### Fixed
- Fixed potential NaN error when parsing userId in auth controller by adding defensive array check for route parameters

## [2.1.3] - 2026-03-02

### Added
- Added local CI/CD testing capability using [act](https://github.com/nektos/act) - allows running GitHub Actions workflows locally before pushing to GitHub
- Updated CI/CD Guide with detailed instructions for using act locally

## [2.1.2] - 2026-03-02

### Fixed
- Fixed "minimatch is not a function" error in CI/CD tests by using selective npm overrides (targeting only glob and ignore-walk packages) instead of global minimatch override, maintaining security patch for CVE-2024-4067

## [2.1.1] - 2026-03-01

### Security
- Patched minimatch ReDoS vulnerability (CVE-2024-4067) via npm overrides

### Fixed
- Critical error masking in supercronic.conf that caused silent backup failures
- Backup directory ownership issue when mounted from host with different permissions
- Missing DATABASE_URL parsing validation in docker-entrypoint.sh
- Improved health monitor process group handling for cleaner shutdown

## [2.1.0] - 2026-03-01

### Added
- Containerized backup system with supercronic for automated daily backups
- Backup script with SQLite integrity verification and automatic old backup cleanup
- Restore test script to verify backup integrity after each backup
- Health monitoring for supercronic with automatic restart detection
- Non-root user (appuser) for running application inside containers

### Changed
- Refactored Dockerfile to use node:20-alpine as base image
- Updated docker-entrypoint.sh to handle migrations as root then switch to appuser
- Backup scripts now bundled inside container instead of mounted volumes
- Supercronic now runs inside container with proper health monitoring
- Backup runs at 2 AM, restore test runs at 3 AM (separated for better visibility)

### Fixed
- Silent failure when supercronic dies - now exits with error to trigger container restart
- Restore test failures now properly visible in logs (separated from backup command)

## [2.0.5] - 2026-02-28

### Security
- Fixed H2C smuggling vulnerability in nginx.conf - use $http_upgrade for Upgrade header instead of $connection_upgrade
- Fixed Host header validation issue in nginx.conf - use literal backend:3010 instead of $server_name to prevent host header injection
- Fixed Dockerfile instruction ordering so USER directive comes before HEALTHCHECK (resolves Semgrep missing-user warning)

## [2.0.3] - 2026-02-28

### Security
- Upgraded Semgrep GitHub Action to latest version to resolve false positive findings
- Verified all security controls are properly implemented in Dockerfiles and nginx.conf

## [2.0.2] - 2026-02-26

### Security
- Fixed Semgrep SARIF configuration to properly generate and upload scan results

### Changed
- Updated all version references to 2.0.2 across the project

## [2.0.1] - 2026-02-26

### Security
- Fixed Dockerfile non-root user configuration to prevent privilege escalation
- Removed hardcoded session secret from docker-compose.yml (now requires environment variable)
- Fixed nginx H2C smuggling vulnerability by disabling HTTP/2 cleartext
- Fixed nginx request-host validation to prevent host header injection

### Changed
- Updated all version references to 2.0.1 across the project
- Updated GitHub Actions workflow to use correct semgrep-action input names

## [2.0.0] - 2026-02-22

### Added
- E2E testing with Playwright (78 tests covering auth, chores, recurring chores, pocket money)
- Response compression middleware (50-70% size reduction for API responses)
- Request timing middleware with slow request logging (>1s threshold)
- Frontend lazy loading (40% initial bundle size reduction)
- Background job for automatic daily occurrence generation
- Email notifications via SMTP (chore assigned, completed, points earned)
- PWA support with offline capabilities and installable app
- Statistics dashboard with completion rates, point trends, and activity feed
- Parent-only authorization for statistics routes with `requireParent` middleware

### Changed
- Improved frontend performance with code splitting and lazy loading
- Enhanced notification system with multi-channel support (ntfy.sh + email)
- Better monitoring with request timing and slow query alerts
- Refactored occurrence job `getAssignedUserIds()` to accept `lastOccurrence` as parameter, eliminating duplicate database queries

### Fixed
- N+1 query pattern in statistics service - replaced 4 separate count queries with single groupBy aggregation
- Duplicate database queries in occurrence job - refactored to pass `lastOccurrence` as parameter

### Security
- Fixed XSS vulnerability in email templates - added `escapeHtml()` function to sanitize user-controlled data

### Documentation
- Updated ADMIN-GUIDE.md with email notifications, PWA features, and statistics dashboard sections
- Updated USER-GUIDE.md with PWA installation and offline usage instructions
- Updated AUTOMATED-TESTING.md with E2E testing section
- Updated QUICK-REFERENCE.md with new features
- Updated version references in all documentation files to 2.0.0
- Created MANUAL-TESTING.md with 78 test cases (60 parent, 18 child)
- Created PRODUCTION-INSTALLATION.md with complete Docker deployment guide

### Technical Details
- Added @playwright/test for E2E testing
- Added compression and @types/compression
- Added node-cron for background jobs
- Added nodemailer for email
- Added vite-plugin-pwa for PWA
- Added recharts for statistics charts
- Database schema updated with email notification fields

## [1.9.0] - 2026-02-22

### Added
- Compound database indexes for improved query performance
  - ChoreAssignment: indexes for calendar views, user dashboard, overdue detection
  - RecurringChore: index for active recurring chores by user
  - PointTransaction: index for transaction history queries
- Caching layer with node-cache for templates and categories
  - 10-minute default TTL with configurable durations
  - Cache statistics endpoint at GET /api/health/cache
  - Automatic cache invalidation on data changes
- Security.txt endpoint at /.well-known/security.txt (RFC 9116 compliant)
- SECURITY.md documentation with vulnerability reporting policy
- Frontend component tests (154 tests across 14 test files)
  - Common components: Button, Input, Modal, Loading, ErrorBoundary, PasswordStrengthIndicator
  - Chores components: ChoreCard, ChoreList, ChoreForm, ChoreFilters
  - Layout components: Navbar, Sidebar
  - Notification components: NotificationBell
  - Pocket Money components: PocketMoneyCard

### Changed
- Improved database query performance with compound indexes
- Enhanced template and category retrieval with caching

### Technical Details
- Added node-cache dependency
- Added @types/node-cache dev dependency
- Database schema updated with new indexes

## [1.8.0] - 2026-02-21

### Fixed
- Version number synchronization across all project files
  - Aligned backend/package.json version with .env APP_VERSION
  - Aligned frontend/package.json version with .env APP_VERSION
  - Updated version.ts fallback value to match current version
  - CHANGELOG now reflects the actual application version (1.8.0)

## [1.0.2] - 2026-02-21

### Fixed
- CI/CD pipeline frontend test failures
  - Changed frontend test script from `vitest` (watch mode) to `vitest run` (single run mode)
  - Vitest was running in watch mode by default, causing CI pipeline to hang indefinitely
  - Tests now complete and exit properly in CI environment

## [1.0.1] - 2026-02-21

### Fixed
- CI/CD pipeline coverage test failures
  - Separated Jest configurations for unit tests and integration tests
  - Created `jest.integration.config.js` for integration tests with proper setup/teardown
  - Modified `jest.config.js` to exclude integration tests from unit test runs
  - Updated npm scripts to use correct configuration for each test type
  - Integration tests now run serially with `--runInBand` to avoid database conflicts

### Added
- Dependabot configuration for automated dependency scanning
  - Weekly checks for npm dependencies (backend and frontend)
  - Monthly checks for GitHub Actions and Docker base images
  - Automatic grouping of minor and patch updates
  - Proper labeling and reviewer assignment for PRs

## [1.4.0] - 2026-02-17

### Added
- **Pocket Money System** - Complete system for managing children's allowances
  - Points-to-currency conversion (configurable rate)
  - Base amount configuration (fixed monthly allowance added to each child's pocket money)
  - Transaction types: EARNED, BONUS, DEDUCTION, PENALTY, PAYOUT, ADVANCE, ADJUSTMENT
  - Payout periods: WEEKLY or MONTHLY
  - Advance payment support
  - Projected earnings calculation
  - Frontend components: PocketMoneyCard, PointHistoryList, PocketMoneyDashboard, ConfigurationForm, BonusDeductionModal, PayoutModal
  - Parent dashboard for managing all children's finances

## [1.3.0] - 2026-02-17

### Changed
- Centralized configuration in single root .env file
  - All configuration now in `dev/chore-ganizer/.env`
  - Configuration changes no longer require Docker rebuild
  - Frontend uses runtime config injection via config.js
  - Added comprehensive .env.example with documentation

### Removed
- Removed nested .env files from backend and frontend directories
- Configuration is now managed centrally

## [1.2.3] - 2026-02-17

### Fixed
- StartDate undefined error when editing recurring chores
  - Added startDate as a dedicated DateTime column in the database
  - Added transformRecurringChore helper to format API responses
  - Properly formats startDate as ISO date string for frontend

## [1.2.2] - 2026-02-17

### Fixed
- Parent edit permission for recurring chores
  - Parents can now edit and delete any recurring chore in the family
  - Removed createdById restriction from update and delete operations
  - Parents are effectively admins with full management access

## [1.2.1] - 2026-02-17

### Fixed
- Round-robin assignment for recurring chores
  - Each occurrence now gets the correct assignee based on its position in the rotation
  - Fixed initial occurrence generation to properly rotate through pool members
  - Fixed update logic to recalculate each pending occurrence individually
  - Fixed completion logic to update all subsequent occurrences with correct rotation

## [1.2.0] - 2026-02-17

### Added
- Calendar integration for recurring chore occurrences
  - Both user calendar and family calendar now display recurring chores
  - Users can complete or skip occurrences directly from the calendar
  - Recurring chores are visually distinguished with a "recurring" label

### Changed
- Child users can now view recurring chores and occurrences
  - Removed createdById filter from list endpoints
  - All family members can view and interact with recurring chores
- All family members can now complete/skip/unskip occurrences

## [1.1.4] - 2026-02-16

### Fixed
- 403 Forbidden error for child users accessing GET /api/users endpoint
  - Removed parent-only authorization restriction from users list endpoint
  - Child users now have read access to family member list for viewing assigned chores

## [1.1.3] - 2026-02-16

### Fixed
- 500 Internal Server Error when creating recurring chores
  - Fixed JSON serialization for Prisma String fields (recurrenceRule, assignedUserIds)
  - Changed from `JSON.parse(JSON.stringify(x))` to `JSON.stringify(x)` for proper string serialization

## [1.1.2] - 2026-02-16

### Fixed
- Node.insertBefore DOM error after login
  - Added dynamic key prop to AppContent component based on auth state
  - Fixed array mutation anti-pattern in Sidebar component

## [1.1.1] - 2026-02-16

### Fixed
- Field name mismatch in RecurrenceRule type between frontend and backend
  - Renamed `byDayOfWeek` to `dayOfWeek`
  - Renamed `byDayOfMonth` to `dayOfMonth`
  - Renamed `byNthWeekday` to `nthWeekday`

## [1.1.0] - 2026-02-16

### Added
- Version numbering system with environment file support
- Chore Definition selection when creating recurring chores
  - Dropdown to select existing template as base
  - Pre-fills title, description, points, and category

### Changed
- Renamed "Templates" to "Chore Definitions" throughout the UI
  - Navigation labels
  - Page titles and headings
  - Form labels and buttons

## [1.0.0] - 2026-02-16

### Added
- Recurring Chores System
  - Backend: 4 new Prisma models (RecurringChore, ChoreOccurrence, RecurringChoreFixedAssignee, RecurringChoreRoundRobinPool)
  - Backend: Recurrence service for generating occurrence dates
  - Backend: 9 new API endpoints for CRUD and occurrence management
  - Frontend: RecurrenceRuleEditor component for configuring recurrence patterns
  - Frontend: AssignmentModeSelector component for fixed/round-robin/mixed assignments
  - Frontend: OccurrenceList and OccurrenceCard components for displaying occurrences
  - Frontend: RecurringChoresPage at /recurring-chores route

### Features
- Recurrence patterns: Daily, weekly, monthly, yearly with intervals
- Day-specific patterns: Specific days of week, nth day of month, nth weekday of month
- Assignment modes: Fixed (same person always), Round-robin (rotates on completion), Mixed
- Occurrence management: Complete, skip, and unskip actions
- 30-day occurrence generation window
- Soft delete for recurring chores

### Security
- All recurring chore write operations require parent role
- Occurrence actions (complete/skip/unskip) available to all authenticated users
