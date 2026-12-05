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
  /** Invokes the first frame callback the loop requested (its `frame` function). */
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
  let animationCallbacks: Map<number, FrameRequestCallback>

  beforeEach(() => {
    const context = createMockContext()
    animationCallbacks = new Map()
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
      animationCallbacks.set(id, callback)
      return id
    }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => {
      animationCallbacks.delete(id)
    }))

    harness.context = context
    harness.runNextFrame = (timestamp = 16) => {
      const callback = animationCallbacks.get(1)
      if (!callback) throw new Error('Expected an animation frame callback')
      callback(timestamp)
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  return harness
}
