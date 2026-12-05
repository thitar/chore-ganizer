import {
  PONG_HEIGHT,
  PONG_WIDTH,
  PongGame,
  advancePongGame,
  createPongGame,
  movePaddle,
} from './pong'
import { GameCanvas } from './GameCanvas'
import { toGameX, useGameLoop, type GameCanvasProps } from './useGameLoop'

function drawGame(context: CanvasRenderingContext2D, game: PongGame) {
  context.fillStyle = '#11111a'
  context.fillRect(0, 0, PONG_WIDTH, PONG_HEIGHT)

  context.setLineDash([8, 12])
  context.strokeStyle = '#2b2b3a'
  context.beginPath()
  context.moveTo(0, PONG_HEIGHT / 2)
  context.lineTo(PONG_WIDTH, PONG_HEIGHT / 2)
  context.stroke()
  context.setLineDash([])

  context.fillStyle = '#8b5cf6'
  context.fillRect(
    game.playerPaddle.x,
    game.playerPaddle.y,
    game.playerPaddle.width,
    game.playerPaddle.height,
  )
  context.fillStyle = '#38bdf8'
  context.fillRect(
    game.opponentPaddle.x,
    game.opponentPaddle.y,
    game.opponentPaddle.width,
    game.opponentPaddle.height,
  )

  context.fillStyle = '#f5f3ff'
  context.fillRect(game.ball.x, game.ball.y, game.ball.size, game.ball.size)

  context.fillStyle = '#a1a1aa'
  context.font = '600 18px Space Grotesk, sans-serif'
  context.textAlign = 'center'
  context.fillText(String(game.score), PONG_WIDTH / 2, PONG_HEIGHT / 2 - 18)
}

export function PongCanvas({ onGameOver, onRestart, runId }: GameCanvasProps) {
  const { canvasRef, updateGame } = useGameLoop({
    runId,
    onGameOver,
    createGame: createPongGame,
    advance: advancePongGame,
    createRenderer: () => drawGame,
  })

  function movePlayer(pointerEvent: React.PointerEvent<HTMLCanvasElement>) {
    const pointerX = toGameX(pointerEvent.currentTarget, pointerEvent.clientX, PONG_WIDTH)
    updateGame(game => movePaddle(game, pointerX))
  }

  function handlePointerDown(pointerEvent: React.PointerEvent<HTMLCanvasElement>) {
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId)
    movePlayer(pointerEvent)
  }

  return (
    <GameCanvas
      canvasRef={canvasRef}
      title="Pong"
      width={PONG_WIDTH}
      height={PONG_HEIGHT}
      onRestart={onRestart}
      onPointerDown={handlePointerDown}
      onPointerMove={movePlayer}
    />
  )
}
