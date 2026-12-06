import { readFileSync } from 'fs'
import { join } from 'path'

// What build is running, for /api/health. Read once at startup.
// - version: package.json (two levels up from both src/config and dist/config).
// - commit: written into the image at build time from the GIT_COMMIT build arg
//   (backend/Dockerfile); "unknown" outside Docker or when built without it.

function readVersion(): string {
  const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8'))
  return String(pkg.version)
}

function readCommit(): string {
  const file = process.env.BUILD_COMMIT_FILE || '/etc/chore-ganizer/COMMIT'
  try {
    return readFileSync(file, 'utf8').trim() || 'unknown'
  } catch {
    return 'unknown'
  }
}

export const buildInfo = { version: readVersion(), commit: readCommit() }
