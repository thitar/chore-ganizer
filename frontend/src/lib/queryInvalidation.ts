import type { QueryClient, QueryKey } from '@tanstack/react-query'

/**
 * Things that happen in the domain which make cached server state stale.
 * Hooks and pages announce the event; this module owns which queries it touches.
 */
export type DomainEvent =
  | 'choreCreated'
  | 'choreUpdated'
  | 'choreDeleted'
  | 'choreCompleted'
  | 'choreReverted'
  | 'choreRescheduled'
  | 'choreCancelled'
  | 'choreCancelledWithPenalty'
  | 'recurringChoreCreated'
  | 'recurringChoreDeleted'
  | 'templateChanged'
  | 'pointsAdjusted'
  | 'gameScoreSubmitted'
  | 'usersChanged'
  | 'userColorChanged'
  | 'notificationTopicChanged'
  | 'passwordChanged'
  | 'loggedIn'

// Keys match by prefix: ['points'] covers ['points', 'gamification'], ['calendar'] covers ['calendar', y, m].
const ASSIGNMENTS = ['assignments']
const OVERDUE = ['overdue']
const CALENDAR = ['calendar']
const POINTS = ['points']
const GAMES = ['games']
const TEMPLATES = ['templates']
const RECURRING = ['recurring-chores']
const USERS = ['users']
const AUTH = ['auth']
const ME = ['auth', 'me']

/** Every view that lists chore instances (each embeds status, due date, template and assignee colour). */
const CHORE_VIEWS = [ASSIGNMENTS, OVERDUE, CALENDAR]
/** Points totals, gamification, and game unlocks (badges are earned from completions/points). */
const REWARDS = [POINTS, GAMES]

export const INVALIDATIONS = {
  choreCreated: CHORE_VIEWS,
  choreUpdated: CHORE_VIEWS,
  choreDeleted: CHORE_VIEWS,
  choreCompleted: [...CHORE_VIEWS, ...REWARDS],
  choreReverted: [...CHORE_VIEWS, ...REWARDS],
  choreRescheduled: CHORE_VIEWS,
  choreCancelled: CHORE_VIEWS,
  choreCancelledWithPenalty: [...CHORE_VIEWS, POINTS],
  recurringChoreCreated: [RECURRING, ...CHORE_VIEWS],
  recurringChoreDeleted: [RECURRING, ...CHORE_VIEWS],
  templateChanged: [TEMPLATES, RECURRING, ...CHORE_VIEWS],
  pointsAdjusted: REWARDS,
  gameScoreSubmitted: [GAMES],
  usersChanged: [USERS, POINTS],
  // The colour is embedded in chore views, recurring chores, points/leaderboards and game leaderboards.
  userColorChanged: [USERS, ME, RECURRING, ...CHORE_VIEWS, ...REWARDS],
  notificationTopicChanged: [USERS, ME],
  passwordChanged: [ME],
  loggedIn: [AUTH],
} satisfies Record<DomainEvent, readonly QueryKey[]>

export function announce(queryClient: QueryClient, event: DomainEvent): Promise<void> {
  const keys: readonly QueryKey[] = INVALIDATIONS[event]
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(() => undefined)
}
