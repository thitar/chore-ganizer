import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { toGameX, useGameLoop, type DrawFrame } from '../games/useGameLoop'
import { setupCanvasHarness } from './helpers/canvasHarness'

interface FakeGame {
  status: 'playing' | 'game-over'
  score: number
  ticks: number
}

const createGame = vi.fn((): FakeGame => ({ status: 'playing', score: 0, ticks: 0 }))
const tick = (game: FakeGame): FakeGame => ({ ...game, ticks: game.ticks + 1 })
const advance = vi.fn((game: FakeGame, _deltaSeconds: number) => tick(game))
const draw = vi.fn<DrawFrame<FakeGame>>()
const createRenderer = vi.fn(() => draw)

function LoopHost({ runId, onGameOver = vi.fn() }: { runId: number; onGameOver?: (score: number) => void }) {
  // Inline options on purpose: a parent re-render must not restart the run.
  const { canvasRef } = useGameLoop({
    runId,
    onGameOver,
    createGame: () => createGame(),
    advance: (game, dt) => advance(game, dt),
    createRenderer: () => createRenderer(),
  })
  return <canvas ref={canvasRef} />
}

describe('useGameLoop', () => {
  const harness = setupCanvasHarness()

  beforeEach(() => {
    vi.clearAllMocks()
    advance.mockImplementation(tick)
  })

  it('draws the fresh game at timestamp 0 before the first frame', () => {
    render(<LoopHost runId={0} />)

    expect(createGame).toHaveBeenCalledOnce()
    expect(draw).toHaveBeenCalledWith(harness.context, expect.objectContaining({ ticks: 0 }), 0)
    expect(advance).not.toHaveBeenCalled()
  })

  it('advances with a zero delta on the first frame, then real elapsed seconds', () => {
    render(<LoopHost runId={0} />)

    harness.runNextFrame(1000)
    harness.runNextFrame(1250)

    expect(advance.mock.calls.map(call => call[1])).toEqual([0, 0.25])
    expect(draw).toHaveBeenLastCalledWith(harness.context, expect.objectContaining({ ticks: 2 }), 1250)
  })

  it('reports game-over once and stops requesting frames', () => {
    const onGameOver = vi.fn()
    advance.mockImplementation(game => ({ ...game, score: 9, status: 'game-over' }))
    render(<LoopHost runId={0} onGameOver={onGameOver} />)

    harness.runNextFrame()
    harness.runNextFrame(32)

    expect(onGameOver).toHaveBeenCalledOnce()
    expect(onGameOver).toHaveBeenCalledWith(9)
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
  })

  it('cancels the active animation frame on unmount', () => {
    const { unmount } = render(<LoopHost runId={0} />)

    unmount()

    expect(cancelAnimationFrame).toHaveBeenCalledWith(1)
  })

  it('does not restart the run when the parent re-renders with new option closures', () => {
    const { rerender } = render(<LoopHost runId={0} />)

    rerender(<LoopHost runId={0} />)

    expect(createGame).toHaveBeenCalledOnce()
    expect(createRenderer).toHaveBeenCalledOnce()
  })

  it('starts a fresh game and renderer when runId changes', () => {
    const { rerender } = render(<LoopHost runId={0} />)
    harness.runNextFrame()

    rerender(<LoopHost runId={1} />)

    expect(cancelAnimationFrame).toHaveBeenCalledWith(2)
    expect(createGame).toHaveBeenCalledTimes(2)
    expect(createRenderer).toHaveBeenCalledTimes(2)
    expect(draw).toHaveBeenLastCalledWith(harness.context, expect.objectContaining({ ticks: 0 }), 0)
  })

  it('reports game-over again for the next run after a restart', () => {
    const onGameOver = vi.fn()
    advance.mockImplementation(game => ({ ...game, score: 3, status: 'game-over' }))
    const { rerender } = render(<LoopHost runId={0} onGameOver={onGameOver} />)
    harness.runNextFrame()

    rerender(<LoopHost runId={1} onGameOver={onGameOver} />)
    const latestFrame = vi.mocked(requestAnimationFrame).mock.lastCall![0]
    latestFrame(16)

    expect(onGameOver).toHaveBeenCalledTimes(2)
  })
})

describe('toGameX', () => {
  it('maps a client x through the canvas CSS box into game coordinates', () => {
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 10, width: 400 } as DOMRect)

    expect(toGameX(canvas, 310, 800)).toBe(600)
  })
})
