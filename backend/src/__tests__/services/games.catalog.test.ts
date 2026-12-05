import { readFileSync } from 'fs'
import { join } from 'path'
import { GAME_DEFS, isGameId, listGameIds } from '../../services/games.catalog'
import { BADGE_CATALOG } from '../../services/gamification.service'

// The frontend registry imports .tsx canvases, so it can't be loaded as a
// module here, and a frontend test can't import backend code (the frontend
// image build type-checks src/ with only frontend/ in its context). Read the
// registry as text instead and compare its game ids against GAME_DEFS.
const REGISTRY_PATH = join(__dirname, '../../../../frontend/src/games/registry.ts')

function frontendRegistryIds(): string[] {
  const source = readFileSync(REGISTRY_PATH, 'utf8')
  return [...source.matchAll(/^\s*id:\s*'([A-Z0-9_]+)',?\s*$/gm)].map(m => m[1])
}

describe('game catalogue', () => {
  it('lists the same game ids as the frontend registry, in the same order', () => {
    const ids = frontendRegistryIds()
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).toEqual(listGameIds())
  })

  it('unlocks every game with a badge that exists in BADGE_CATALOG', () => {
    const badgeIds = new Set(BADGE_CATALOG.map(b => b.id))
    for (const [gameId, def] of Object.entries(GAME_DEFS)) {
      expect({ gameId, known: badgeIds.has(def.unlockBadge) }).toEqual({ gameId, known: true })
    }
  })

  it('recognises only own game ids', () => {
    expect(isGameId('SNAKE')).toBe(true)
    expect(isGameId('snake')).toBe(false)
    expect(isGameId('BOGUS')).toBe(false)
    expect(isGameId('toString')).toBe(false)
    expect(isGameId('constructor')).toBe(false)
  })
})
