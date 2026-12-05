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
  const ids = [...source.matchAll(/^\s*id:\s*'([A-Z0-9_]+)',?\s*$/gm)].map(m => m[1])
  // Every entry has exactly one Canvas, so a registry reformat that the id
  // regex no longer matches fails here instead of quietly dropping games.
  const entries = source.match(/^\s*Canvas:\s*\w+,\s*$/gm)?.length ?? 0
  expect({ idsFound: ids.length }).toEqual({ idsFound: entries })
  return ids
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
