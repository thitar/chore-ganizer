import { PongCanvas } from './PongCanvas'
import { SnakeCanvas } from './SnakeCanvas'
import { BreakoutCanvas } from './BreakoutCanvas'
import { SpaceInvadersCanvas } from './SpaceInvadersCanvas'
import { FlappyBirdCanvas } from './FlappyBirdCanvas'
import type { GameRunProps } from './useGameLoop'

export interface GameRegistryEntry {
  id: string
  title: string
  description: string
  /** Short instruction lines shown on the game card */
  instructions: string[]
  Canvas: React.ComponentType<GameRunProps>
}

/**
 * Data-driven games registry. GamesPage renders one <GameCard> per entry
 * via the generic `useSubmitScore` hook (`useSubmitScore().mutateAsync({ gameId, score })`),
 * so adding a game is a single registry line with zero page/API churn.
 * Backend parity: ids (and their order) must match GAME_DEFS in
 * backend/src/services/games.catalog.ts — enforced by the backend test
 * src/__tests__/services/games.catalog.test.ts. The unlock badge and its label
 * come from the API (`GameStatus.unlockLabel`).
 *
 * PONG, SNAKE, BREAKOUT, SPACE_INVADERS, and FLAPPY_BIRD are shipped —
 * all 5 games in the intended lineup.
 */
export const GAME_REGISTRY: GameRegistryEntry[] = [
  {
    id: 'PONG',
    title: 'Pong',
    description: 'Keep the ball in play and build your score.',
    instructions: ['Move the paddle with your pointer.', 'Survive as long as you can.'],
    Canvas: PongCanvas,
  },
  {
    id: 'SNAKE',
    title: 'Snake',
    description: 'Collect apples and avoid the walls.',
    instructions: ['Swipe to steer the snake.', 'Eat apples to grow.'],
    Canvas: SnakeCanvas,
  },
  {
    id: 'BREAKOUT',
    title: 'Breakout',
    description: 'Clear every board to level up, and catch falling power-ups along the way.',
    instructions: ['Move the paddle with your pointer.', 'Catch power-ups — clear the board to level up.'],
    Canvas: BreakoutCanvas,
  },
  {
    id: 'SPACE_INVADERS',
    title: 'Space Invaders',
    description: 'Hold the line against the descending enemy formation.',
    instructions: ['Drag to move your ship.', 'Fires automatically — just dodge and steer.'],
    Canvas: SpaceInvadersCanvas,
  },
  {
    id: 'FLAPPY_BIRD',
    title: 'Flappy Bird',
    description: 'Tap to flap and thread the bird through each pipe gap.',
    instructions: ['Tap anywhere to flap.', 'Avoid the pipes, ground, and ceiling.'],
    Canvas: FlappyBirdCanvas,
  },
]
