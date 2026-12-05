import { createApiClient } from '../lib/apiClient'

const api = createApiClient('/api/games')

export interface GameLeaderboardEntry {
  user: { id: number; name: string; color: string }
  score: number
}

export interface GameStatus {
  unlocked: boolean
  /** Name of the badge that unlocks the game, e.g. "10 Chores". */
  unlockLabel: string
  personalBest: number | null
  leaderboard: GameLeaderboardEntry[] | null
}

export type GamesSummary = Record<string, GameStatus>

export interface GameScoreResult {
  personalBest: number
  isNewBest: boolean
}

export async function getGames(): Promise<GamesSummary> {
  const response = await api.get('/me')
  return response.data.data
}

export async function submitScore(gameId: string, score: number): Promise<GameScoreResult> {
  const response = await api.post(`/${gameId}/scores`, { score })
  return response.data.data
}

export function hasUnlockedGame(games: GamesSummary | undefined): boolean {
  return Object.values(games ?? {}).some(game => game.unlocked)
}
