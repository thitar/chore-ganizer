import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { createSnakeGame, type SnakeGame } from '../games/snake'
import { SnakeCanvas } from '../games/SnakeCanvas'
import { setupCanvasHarness } from './helpers/canvasHarness'

const snakeTestState = vi.hoisted(() => ({
  nextGame: null as SnakeGame | null,
}))

vi.mock('../games/snake', async () => {
  const actual = await vi.importActual<typeof import('../games/snake')>('../games/snake')
  return {
    ...actual,
    advanceSnakeGame: vi.fn((game: SnakeGame, deltaSeconds: number) =>
      snakeTestState.nextGame ?? actual.advanceSnakeGame(game, deltaSeconds)),
    steerSnake: vi.fn(actual.steerSnake),
  }
})

function pointer(canvas: HTMLCanvasElement, type: 'pointerdown' | 'pointerup', clientX: number, clientY: number) {
  const event = new Event(type, { bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  Object.defineProperty(event, 'clientX', { value: clientX })
  Object.defineProperty(event, 'clientY', { value: clientY })
  fireEvent(canvas, event)
}

function swipe(canvas: HTMLCanvasElement, dx: number, dy: number) {
  pointer(canvas, 'pointerdown', 100, 100)
  pointer(canvas, 'pointerup', 100 + dx, 100 + dy)
}

function renderSnake() {
  const { container, ...rest } = render(<SnakeCanvas onGameOver={vi.fn()} onRestart={vi.fn()} runId={0} />)
  return { canvas: container.querySelector('canvas')!, ...rest }
}

describe('SnakeCanvas', () => {
  const harness = setupCanvasHarness()

  beforeEach(() => {
    vi.clearAllMocks()
    snakeTestState.nextGame = null
  })

  it('steers on a pointer swipe past the threshold', async () => {
    const { steerSnake } = await import('../games/snake')
    const { canvas } = renderSnake()

    swipe(canvas, 0, -40)

    expect(steerSnake).toHaveBeenCalledWith(expect.anything(), 'up')
  })

  it('carries a queued swipe into the next advanced frame', async () => {
    const { advanceSnakeGame } = await import('../games/snake')
    const { canvas } = renderSnake()

    swipe(canvas, 0, 40)
    harness.runNextFrame()

    const [gameSeenByEngine] = vi.mocked(advanceSnakeGame).mock.calls[0]
    expect(gameSeenByEngine.nextDirection).toBe('down')
  })

  it('ignores a pointer movement under the swipe threshold', async () => {
    const { steerSnake } = await import('../games/snake')
    const { canvas } = renderSnake()

    swipe(canvas, 15, -15)

    expect(steerSnake).not.toHaveBeenCalled()
  })

  it('resolves a diagonal swipe by its dominant axis', async () => {
    const { steerSnake } = await import('../games/snake')
    const { canvas } = renderSnake()

    swipe(canvas, 30, -50)
    swipe(canvas, -50, 30)

    expect(vi.mocked(steerSnake).mock.calls.map(call => call[1])).toEqual(['up', 'left'])
  })

  it('drops a swipe whose pointer was cancelled mid-gesture', async () => {
    const { steerSnake } = await import('../games/snake')
    const { canvas } = renderSnake()

    pointer(canvas, 'pointerdown', 100, 100)
    fireEvent.pointerCancel(canvas)
    pointer(canvas, 'pointerup', 100, 160)

    expect(steerSnake).not.toHaveBeenCalled()
  })

  it('steers on a touch swipe fallback', async () => {
    const { steerSnake } = await import('../games/snake')
    const { canvas } = renderSnake()

    fireEvent.touchStart(canvas, { touches: [{ clientX: 100, clientY: 100 }] })
    fireEvent.touchEnd(canvas, { changedTouches: [{ clientX: 100, clientY: 150 }] })

    expect(steerSnake).toHaveBeenCalledWith(expect.anything(), 'down')
  })

  it('draws the game-over overlay and reports the final score', () => {
    const onGameOver = vi.fn()
    snakeTestState.nextGame = { ...createSnakeGame(), score: 5, status: 'game-over' }
    render(<SnakeCanvas onGameOver={onGameOver} onRestart={vi.fn()} runId={0} />)

    harness.runNextFrame()

    expect(onGameOver).toHaveBeenCalledWith(5)
    expect(harness.context.fillText).toHaveBeenCalledWith('Game Over', expect.any(Number), expect.any(Number))
  })

  it('exposes restart during an active run', () => {
    const onRestart = vi.fn()
    render(<SnakeCanvas onGameOver={vi.fn()} onRestart={onRestart} runId={0} />)

    fireEvent.click(screen.getByRole('button', { name: 'Restart Snake' }))

    expect(onRestart).toHaveBeenCalledOnce()
  })
})
