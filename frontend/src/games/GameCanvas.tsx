import type { CanvasHTMLAttributes, RefObject } from 'react'
import { Button } from '../components/ui/Button'

interface GameCanvasProps
  extends Omit<CanvasHTMLAttributes<HTMLCanvasElement>, 'className' | 'width' | 'height' | 'ref'> {
  canvasRef: RefObject<HTMLCanvasElement | null>
  /** Game title: the canvas is labelled "<title> game", the button "Restart <title>". */
  title: string
  width: number
  height: number
  onRestart: () => void
  /** Tailwind aspect + background classes; must match width/height and the game's clear colour. */
  frameClassName?: string
}

/** The shared canvas + Restart markup every game renders; input handlers pass through. */
export function GameCanvas({
  canvasRef,
  title,
  width,
  height,
  onRestart,
  frameClassName = 'aspect-[8/5] bg-[#11111a]',
  ...canvasHandlers
}: GameCanvasProps) {
  return (
    <div className="space-y-3">
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        aria-label={`${title} game`}
        className={`${frameClassName} w-full touch-none rounded-2xl border border-edge`}
        {...canvasHandlers}
      />
      <Button variant="secondary" onClick={onRestart}>
        {`Restart ${title}`}
      </Button>
    </div>
  )
}
