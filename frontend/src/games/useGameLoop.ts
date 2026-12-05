import { useCallback, useEffect, useRef } from 'react'

/** Props every game canvas receives from GamesPage via the registry. */
export interface GameCanvasProps {
  onGameOver: (score: number) => void
  onRestart: () => void
  runId: number
}

/** The slice of a game's state the loop itself needs. */
export interface LoopGame {
  status: string
  score: number
}

/** Draws one frame. `timestamp` is 0 for the pre-first-frame draw. */
export type DrawFrame<G> = (context: CanvasRenderingContext2D, game: G, timestamp: number) => void

export interface GameLoopOptions<G extends LoopGame> {
  /** Changing it starts a fresh run: new game, new renderer, game-over re-armed. */
  runId: number
  onGameOver: (score: number) => void
  createGame: () => G
  /** Pure engine step. Engines clamp `deltaSeconds` themselves. */
  advance: (game: G, deltaSeconds: number) => G
  /**
   * Called once per run to get that run's draw function. Per-run effect state
   * (level-up flashes, explosions) lives in its closure, so a restart drops it.
   * The draw function sees every frame's game, so it is also where engine-reported
   * events (`leveledUp`, `lastKilled`, ...) turn into effects.
   */
  createRenderer: () => DrawFrame<G>
}

/**
 * Owns a game canvas's requestAnimationFrame loop: create the game per run,
 * advance and draw each frame, report game-over exactly once and stop, cancel
 * on unmount or restart. Options are read through a ref, so inline closures
 * are fine — only `runId` restarts the run.
 *
 * Input handlers call the returned `updateGame` with a pure engine step
 * (e.g. `game => movePaddle(game, x)`); the next frame picks the result up.
 * Before the first run has started it is a no-op.
 */
export function useGameLoop<G extends LoopGame>(options: GameLoopOptions<G>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const optionsRef = useRef(options)
  optionsRef.current = options
  const gameRef = useRef<G | null>(null)

  const { runId } = options

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return

    let animationFrame = 0
    let lastTimestamp: number | null = null
    let active = true
    let gameOverReported = false

    const draw = optionsRef.current.createRenderer()
    gameRef.current = optionsRef.current.createGame()
    draw(context, gameRef.current, 0)

    const frame = (timestamp: number) => {
      if (!active) return
      const deltaSeconds = lastTimestamp === null ? 0 : (timestamp - lastTimestamp) / 1000
      lastTimestamp = timestamp
      const game = optionsRef.current.advance(gameRef.current!, deltaSeconds)
      gameRef.current = game
      draw(context, game, timestamp)

      if (game.status === 'game-over') {
        if (!gameOverReported) {
          gameOverReported = true
          optionsRef.current.onGameOver(game.score)
        }
        return
      }

      animationFrame = requestAnimationFrame(frame)
    }

    animationFrame = requestAnimationFrame(frame)

    return () => {
      active = false
      cancelAnimationFrame(animationFrame)
    }
  }, [runId])

  const updateGame = useCallback((step: (game: G) => G) => {
    if (gameRef.current) gameRef.current = step(gameRef.current)
  }, [])

  return { canvasRef, updateGame }
}

/** Maps a pointer's clientX through the canvas's CSS box into game-space x. */
export function toGameX(canvas: HTMLCanvasElement, clientX: number, gameWidth: number): number {
  const bounds = canvas.getBoundingClientRect()
  return (clientX - bounds.left) * (gameWidth / bounds.width)
}
