import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { GamesPage } from '../pages/GamesPage'
import { GAME_REGISTRY } from '../games/registry'
import type { GameRunProps } from '../games/useGameLoop'

// Cases are generated from GAME_REGISTRY, so adding a game needs no edits here.
// The registry is mocked only to swap each real canvas for a stub that records
// its props by game id; ids, titles and order stay the real ones.
const canvasProps = vi.hoisted(() => new Map<string, GameRunProps>())

vi.mock('../games/registry', async importOriginal => {
  const actual = await importOriginal<typeof import('../games/registry')>()
  return {
    ...actual,
    GAME_REGISTRY: actual.GAME_REGISTRY.map(entry => ({
      ...entry,
      Canvas: (props: GameRunProps) => {
        canvasProps.set(entry.id, props)
        return (
          <div data-testid={`canvas-${entry.id}`}>
            <button onClick={props.onRestart}>Restart {entry.title}</button>
          </div>
        )
      },
    })),
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../hooks/useGames', () => ({
  useGames: vi.fn(),
  useSubmitScore: vi.fn(),
}))

vi.mock('../hooks/usePoints', () => ({
  useGamification: vi.fn().mockReturnValue({ data: undefined, isLoading: false }),
}))

import { useAuth } from '../hooks/useAuth'
import { useGames, useSubmitScore } from '../hooks/useGames'
import type { GamesSummary, GameStatus } from '../api/games.api'

const child = { id: 2, email: 'alice@test.com', name: 'Alice', role: 'CHILD', color: '#10B981' }
const parent = { id: 1, email: 'dad@test.com', name: 'Dad', role: 'PARENT', color: '#3B82F6' }

const FIRST = GAME_REGISTRY[0]

function mockAuth(user: typeof child | typeof parent = child) {
  ;(useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
    user,
    isLoading: false,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
  })
}

function unlockLabelFor(id: string) {
  return `${id} badge label`
}

function locked(id: string): GameStatus {
  return { unlocked: false, unlockLabel: unlockLabelFor(id), personalBest: null, leaderboard: null }
}

/** Every registry game locked, except the overrides given by game id. */
function gamesRecord(overrides: Record<string, Partial<GameStatus>> = {}): GamesSummary {
  return Object.fromEntries(
    GAME_REGISTRY.map(({ id }) => [id, { ...locked(id), ...overrides[id] }]),
  )
}

const UNLOCKED: Partial<GameStatus> = { unlocked: true, leaderboard: [] }

function mockGames(data: GamesSummary) {
  ;(useGames as ReturnType<typeof vi.fn>).mockReturnValue({
    data,
    isLoading: false,
    error: null,
  })
}

function mockSubmit(mutateAsync = vi.fn().mockResolvedValue({ personalBest: 10, isNewBest: false })) {
  ;(useSubmitScore as ReturnType<typeof vi.fn>).mockReturnValue({
    mutateAsync,
    isPending: false,
  })
  return mutateAsync
}

function renderPage() {
  return render(
    <MemoryRouter>
      <GamesPage />
    </MemoryRouter>,
  )
}

describe('GamesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    canvasProps.clear()
    mockAuth()
    mockGames(gamesRecord())
    mockSubmit()
  })

  it('renders one GameCard per registry entry', () => {
    renderPage()
    for (const { id } of GAME_REGISTRY) {
      expect(screen.getByTestId(`game-card-${id}`)).toBeInTheDocument()
    }
  })

  it('skips a registry entry the API did not return', () => {
    const data = gamesRecord()
    delete data[FIRST.id]
    mockGames(data)
    renderPage()

    expect(screen.queryByTestId(`game-card-${FIRST.id}`)).not.toBeInTheDocument()
    expect(screen.getByTestId(`game-card-${GAME_REGISTRY[1].id}`)).toBeInTheDocument()
  })

  describe.each(GAME_REGISTRY)('$title', ({ id, title }) => {
    it('shows the locked state with the unlock badge label from the API', () => {
      renderPage()

      expect(screen.getByText(`Earn the ${unlockLabelFor(id)} badge to unlock ${title}.`)).toBeInTheDocument()
      expect(screen.queryByTestId(`canvas-${id}`)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: `Launch ${title}` })).not.toBeInTheDocument()
      expect(screen.queryByText(`${title} leaderboard`)).not.toBeInTheDocument()
    })

    it('submits the final score with its game id and reports a new best', async () => {
      const user = userEvent.setup()
      const mutateAsync = mockSubmit(vi.fn().mockResolvedValue({ personalBest: 21, isNewBest: true }))
      mockGames(gamesRecord({ [id]: { unlocked: true, leaderboard: null } }))
      renderPage()

      await user.click(screen.getByRole('button', { name: `Launch ${title}` }))
      act(() => canvasProps.get(id)!.onGameOver(21))

      await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ gameId: id, score: 21 }))
      expect(screen.getByText(`${title} score: 21`)).toBeInTheDocument()
      expect(screen.getByText('New best score!')).toBeInTheDocument()
    })

    it('restarts an active run and clears its final submission state', async () => {
      const user = userEvent.setup()
      mockGames(gamesRecord({ [id]: { unlocked: true, leaderboard: null } }))
      renderPage()

      await user.click(screen.getByRole('button', { name: `Launch ${title}` }))
      expect(canvasProps.get(id)!.runId).toBe(1)

      await user.click(screen.getByRole('button', { name: `Restart ${title}` }))

      expect(canvasProps.get(id)!.runId).toBe(2)
      expect(screen.queryByText(new RegExp(`${title} score:`))).not.toBeInTheDocument()
    })
  })

  it('shows a leaderboard only for unlocked games', () => {
    const second = GAME_REGISTRY[1]
    mockGames(gamesRecord({ [FIRST.id]: UNLOCKED }))
    renderPage()

    expect(screen.getByText(`${FIRST.title} leaderboard`)).toBeInTheDocument()
    expect(screen.queryByText(`${second.title} leaderboard`)).not.toBeInTheDocument()
  })

  it('lists leaderboard entries under their own game', () => {
    const second = GAME_REGISTRY[1]
    mockGames(
      gamesRecord({
        [FIRST.id]: { unlocked: true, personalBest: 5, leaderboard: [] },
        [second.id]: {
          unlocked: true,
          personalBest: 7,
          leaderboard: [{ user: { id: 2, name: 'Alice', color: '#10B981' }, score: 7 }],
        },
      }),
    )
    renderPage()

    expect(screen.getByText(`${second.title} leaderboard`).parentElement?.textContent).toContain('Alice')
    expect(screen.getByText(`${FIRST.title} leaderboard`).parentElement?.textContent).toContain('No scores yet.')
  })

  it('shows an unlocked child leaderboard before launch', () => {
    mockGames(
      gamesRecord({
        [FIRST.id]: {
          unlocked: true,
          personalBest: 14,
          leaderboard: [{ user: { id: 2, name: 'Alice', color: '#10B981' }, score: 14 }],
        },
      }),
    )
    renderPage()

    expect(screen.getByText(`${FIRST.title} leaderboard`)).toBeInTheDocument()
    // Alice appears in nav + leaderboard = 2
    expect(screen.getAllByText('Alice')).toHaveLength(2)
    expect(screen.queryByTestId(`canvas-${FIRST.id}`)).not.toBeInTheDocument()
  })

  it('lets a parent play while omitting the child leaderboard', async () => {
    const user = userEvent.setup()
    mockAuth(parent)
    mockGames(gamesRecord({ [FIRST.id]: { unlocked: true, personalBest: 8, leaderboard: null } }))
    renderPage()

    expect(screen.getAllByText(/Best score:/)[0].textContent).toContain('8')
    expect(screen.queryByText(`${FIRST.title} leaderboard`)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `Launch ${FIRST.title}` }))
    expect(screen.getByTestId(`canvas-${FIRST.id}`)).toBeInTheDocument()
  })

  it('offers a single Restart after game-over (the canvas owns it)', async () => {
    const user = userEvent.setup()
    mockSubmit(vi.fn().mockResolvedValue({ personalBest: 21, isNewBest: true }))
    mockGames(gamesRecord({ [FIRST.id]: { unlocked: true, leaderboard: null } }))
    renderPage()

    await user.click(screen.getByRole('button', { name: `Launch ${FIRST.title}` }))
    act(() => canvasProps.get(FIRST.id)!.onGameOver(21))

    expect(await screen.findByText(`${FIRST.title} score: 21`)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /restart/i })).toHaveLength(1)
  })

  it('keeps a failed score and retries submission without replaying', async () => {
    const user = userEvent.setup()
    const mutateAsync = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ personalBest: 16, isNewBest: false })
    mockSubmit(mutateAsync)
    mockGames(gamesRecord({ [FIRST.id]: { unlocked: true, leaderboard: null } }))
    renderPage()

    await user.click(screen.getByRole('button', { name: `Launch ${FIRST.title}` }))
    act(() => canvasProps.get(FIRST.id)!.onGameOver(16))

    await waitFor(() => expect(screen.getByText('Unable to submit score.')).toBeInTheDocument())
    expect(screen.getByText(`${FIRST.title} score: 16`)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry score' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2))
    expect(mutateAsync).toHaveBeenNthCalledWith(2, { gameId: FIRST.id, score: 16 })
    expect(screen.getByText('Best score: 16', { exact: true })).toBeInTheDocument()
    expect(screen.getByText(`${FIRST.title} score: 16`)).toBeInTheDocument()
  })

  it('uses score labels instead of points labels', () => {
    mockGames(
      gamesRecord({
        [FIRST.id]: {
          unlocked: true,
          personalBest: 14,
          leaderboard: [{ user: { id: 2, name: 'Alice', color: '#10B981' }, score: 14 }],
        },
      }),
    )
    renderPage()

    expect(screen.getAllByText(/Best score:/)[0].textContent).toContain('Best score: 14')
    expect(screen.getByText('Score')).toBeInTheDocument()
    expect(screen.queryByText('pts')).not.toBeInTheDocument()
  })
})
