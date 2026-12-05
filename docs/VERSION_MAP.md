# Version Bump Map

Every PR that changes app behavior must bump `APP_VERSION`. If unsure what version to bump to, ask the user.

## Files to update (all must match)

| File | Field | Example |
|------|-------|---------|
| `backend/package.json` | `"version"` | `"version": "3.2.2"` |
| `frontend/package.json` | `"version"` | `"version": "3.2.2"` |
| `backend/package-lock.json` | `"version"` (root + `packages[""]`) | written by `npm version` |
| `frontend/package-lock.json` | `"version"` (root + `packages[""]`) | written by `npm version` |
| `.env.example` | `APP_VERSION=` | `APP_VERSION=3.2.2` |
| `CHANGELOG.md` | New `## [x.y.z]` header | Add entry for the version |
| `.env` (gitignored, **user step**) | `APP_VERSION=` | agents can't read or edit it; tell the user to update it, or `./docker-compose.sh up --build -d` syncs it |

## Process

1. In `backend/` and in `frontend/`: `npm version <x.y.z> --no-git-tag-version`. This updates `package.json` and both version fields of `package-lock.json` and nothing else. Leave dependency resolution alone: deleting the lockfile or `node_modules` to "regenerate" it re-resolves and can silently upgrade transitive dependencies, and `sed` on a lockfile corrupts it.
2. Edit `.env.example`'s `APP_VERSION` to match.
3. Add the `CHANGELOG.md` entry.
4. Commit everything together with the PR changes; tell the user to bump their local `.env`.

Note: `.env`'s `APP_VERSION` is passed to the backend container only (currently unread by backend code) and is kept in sync for consistency/tagging purposes. It does **not** affect what the frontend displays — that's baked into the image from `frontend/package.json` at `docker build` time (`frontend/Dockerfile`), so it's always correct after a rebuild even if `.env` drifts. See `docs/OPERATIONS.md`'s "What happens on container start".
