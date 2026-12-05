import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { GAME_DEFS, isGameId, listGameIds } from './games.catalog'
import { BADGE_CATALOG } from './gamification.service'

export interface GameStatus {
  unlocked: boolean
  /** Name of the badge that unlocks this game, from BADGE_CATALOG. */
  unlockLabel: string
  personalBest: number | null
  leaderboard: { user: { id: number; name: string; color: string }; score: number }[] | null
}

function unlockLabel(gameId: string): string {
  const badgeId = GAME_DEFS[gameId].unlockBadge
  return BADGE_CATALOG.find(b => b.id === badgeId)?.name ?? badgeId
}

async function canPlay(gameId: string, userId: number, role: string): Promise<boolean> {
  if (!isGameId(gameId)) return false
  if (role === 'PARENT') return true

  const def = GAME_DEFS[gameId]

  const badge = await prisma.userBadge.findUnique({
    where: { userId_badgeId: { userId, badgeId: def.unlockBadge } },
  })
  return badge !== null
}

export async function getGames(userId: number, role: string): Promise<Record<string, GameStatus>> {
  const gameIds = listGameIds()

  const entries = await Promise.all(
    gameIds.map(async (gameId): Promise<[string, GameStatus]> => {
      const def = GAME_DEFS[gameId]
      const unlocked = await canPlay(gameId, userId, role)
      const label = unlockLabel(gameId)

      if (!unlocked) {
        return [gameId, { unlocked: false, unlockLabel: label, personalBest: null, leaderboard: null }]
      }

      const personalBest = await prisma.gameHighScore.findUnique({
        where: { userId_game: { userId, game: gameId } },
      })

      if (role === 'PARENT') {
        return [gameId, { unlocked: true, unlockLabel: label, personalBest: personalBest?.score ?? null, leaderboard: null }]
      }

      const scores = await prisma.gameHighScore.findMany({
        where: {
          game: gameId,
          user: { role: 'CHILD', badges: { some: { badgeId: def.unlockBadge } } },
        },
        include: { user: { select: { id: true, name: true, color: true } } },
        orderBy: { score: 'desc' },
      })

      return [
        gameId,
        {
          unlocked: true,
          unlockLabel: label,
          personalBest: personalBest?.score ?? null,
          leaderboard: scores.map(({ user, score }) => ({ user, score })),
        },
      ]
    }),
  )

  return Object.fromEntries(entries)
}

export async function recordScore(gameId: string, userId: number, role: string, score: number) {
  if (!isGameId(gameId)) {
    throw new AppError(`Unknown game: ${gameId}`, 404)
  }
  const def = GAME_DEFS[gameId]

  if (!(await canPlay(gameId, userId, role))) {
    throw new AppError(`${gameId} is locked until you earn the ${def.unlockBadge} badge`, 403)
  }

  const updated = await prisma.gameHighScore.updateMany({
    where: { userId, game: gameId, score: { lt: score } },
    data: { score },
  })
  if (updated.count > 0) {
    return { personalBest: score, isNewBest: true }
  }

  const existing = await prisma.gameHighScore.findUnique({
    where: { userId_game: { userId, game: gameId } },
  })
  if (existing) {
    return { personalBest: existing.score, isNewBest: false }
  }

  try {
    const personalBest = await prisma.gameHighScore.create({ data: { userId, game: gameId, score } })
    return { personalBest: personalBest.score, isNewBest: true }
  } catch (error) {
    if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'P2002') {
      throw error
    }

    const retriedUpdate = await prisma.gameHighScore.updateMany({
      where: { userId, game: gameId, score: { lt: score } },
      data: { score },
    })
    if (retriedUpdate.count > 0) {
      return { personalBest: score, isNewBest: true }
    }

    const persistedScore = await prisma.gameHighScore.findUnique({
      where: { userId_game: { userId, game: gameId } },
    })
    if (persistedScore) {
      return { personalBest: persistedScore.score, isNewBest: false }
    }

    throw error
  }
}
