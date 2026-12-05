// The game catalogue: which games exist and which badge unlocks each.
// Kept free of Prisma and service imports so request schemas can use it.
// Parity with frontend/src/games/registry.ts is enforced by
// src/__tests__/services/games.catalog.test.ts.

export interface GameDef {
  unlockBadge: string
}

export const GAME_DEFS: Record<string, GameDef> = {
  PONG: { unlockBadge: 'ten-chores' },
  SNAKE: { unlockBadge: 'twenty-chores' },
  BREAKOUT: { unlockBadge: 'thirty-chores' },
  SPACE_INVADERS: { unlockBadge: 'fifty-chores' },
  FLAPPY_BIRD: { unlockBadge: 'hundred-points' },
}

export function listGameIds(): string[] {
  return Object.keys(GAME_DEFS)
}

/** Own keys only, so `toString`/`constructor` are not games. */
export function isGameId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(GAME_DEFS, id)
}
