import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { PADDLE_HEIGHT, PADDLE_WIDTH, PONG_HEIGHT } from '../games/pong'
import { PongCanvas } from '../games/PongCanvas'
import { setupCanvasHarness } from './helpers/canvasHarness'

describe('PongCanvas', () => {
  const harness = setupCanvasHarness()

  it('persists pointer paddle movement into the next rendered frame', () => {
    const { container } = render(<PongCanvas onGameOver={vi.fn()} onRestart={vi.fn()} runId={0} />)
    const canvas = container.querySelector('canvas')!

    const pointerMove = new Event('pointermove', { bubbles: true })
    Object.defineProperty(pointerMove, 'clientX', { value: 310 })
    fireEvent(canvas, pointerMove)
    harness.runNextFrame()

    expect(harness.context.fillRect).toHaveBeenCalledWith(
      540,
      PONG_HEIGHT - PADDLE_HEIGHT - 24,
      PADDLE_WIDTH,
      PADDLE_HEIGHT,
    )
  })

  it('exposes restart during an active run', () => {
    const onRestart = vi.fn()
    render(<PongCanvas onGameOver={vi.fn()} onRestart={onRestart} runId={0} />)

    fireEvent.click(screen.getByRole('button', { name: 'Restart Pong' }))

    expect(onRestart).toHaveBeenCalledOnce()
  })
})
