import { afterEach, beforeEach, vi } from 'vitest'

/**
 * Shared jsdom harness for the game canvases: a fake 2D context, a manually
 * driven requestAnimationFrame, and a canvas laid out 400px wide at left=10
 * (so clientX 310 maps to the middle of an 800-wide game).
 *
 * Call it inside a `describe` — it registers its own beforeEach/afterEach.
 * Each test's `vi.mock('../games/<engine>')` must stay in the test file
 * (vi.mock is hoisted per file).
 */
export interface CanvasHarness {
  /** Fresh per test; every method the renderers use is a `vi.fn`. */
  context: CanvasRenderingContext2D
  /**
   * Invokes the most recently requested frame callback. After game-over the loop
   * stops requesting, so calling it again replays the last frame (that is how
   * the "reported once" contract is exercised).
   */
  runNextFrame(timestamp?: number): void
}

// Every 2D-context method the game renderers call. Add here when a renderer
// starts using a new one (the test fails with "is not a function").
const CONTEXT_METHODS = [
  'arc', 'beginPath', 'closePath', 'fill', 'fillRect', 'fillText', 'lineTo', 'moveTo',
  'restore', 'rotate', 'save', 'setLineDash', 'stroke', 'translate',
] as const

function createMockContext(): CanvasRenderingContext2D {
  const context: Record<string, unknown> = { fillStyle: '', strokeStyle: '', font: '', textAlign: '', lineWidth: 1 }
  for (const method of CONTEXT_METHODS) context[method] = vi.fn()
  return context as unknown as CanvasRenderingContext2D
}

export function setupCanvasHarness(): CanvasHarness {
  const harness = {} as CanvasHarness
  let latestFrame: { id: number; callback: FrameRequestCallback } | null

  beforeEach(() => {
    const context = createMockContext()
    latestFrame = null
    let nextAnimationFrameId = 1

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      width: 400,
      top: 0,
      right: 410,
      bottom: 250,
      height: 250,
      x: 10,
      y: 0,
      toJSON: vi.fn(),
    })
    Object.defineProperty(HTMLCanvasElement.prototype, 'setPointerCapture', {
      configurable: true,
      value: vi.fn(),
    })
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      const id = nextAnimationFrameId++
      latestFrame = { id, callback }
      return id
    }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => {
      if (latestFrame?.id === id) latestFrame = null
    }))

    harness.context = context
    harness.runNextFrame = (timestamp = 16) => {
      if (!latestFrame) throw new Error('Expected a pending animation frame callback')
      latestFrame.callback(timestamp)
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  return harness
}
