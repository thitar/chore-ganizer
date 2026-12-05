import { z } from 'zod'
import { isGameId } from '../services/games.catalog'

export const scoreSchema = z.object({
  score: z.number().int('Score must be an integer').min(0).max(1_000_000),
})

export const gameIdParamsSchema = z.object({
  gameId: z.string().refine(isGameId, { message: 'Unknown game' }),
})
