import { QueryClient } from '@tanstack/react-query'
import { vi } from 'vitest'
import { INVALIDATIONS, announce, type DomainEvent } from '../lib/queryInvalidation'

const CHORE_INSTANCE_EVENTS: DomainEvent[] = [
  'choreCreated',
  'choreUpdated',
  'choreDeleted',
  'choreCompleted',
  'choreReverted',
  'choreRescheduled',
  'choreCancelled',
  'choreCancelledWithPenalty',
  'recurringChoreCreated',
  'recurringChoreDeleted',
]

describe('INVALIDATIONS', () => {
  it.each(CHORE_INSTANCE_EVENTS)('%s refreshes assignments, overdue and calendar', (event) => {
    expect(INVALIDATIONS[event]).toEqual(
      expect.arrayContaining([['assignments'], ['overdue'], ['calendar']]),
    )
  })

  it.each(['choreCompleted', 'choreReverted'] as DomainEvent[])(
    '%s refreshes points and games eligibility',
    (event) => {
      expect(INVALIDATIONS[event]).toEqual(expect.arrayContaining([['points'], ['games']]))
    },
  )

  it('a cancel without penalty leaves points alone; with a penalty refreshes them', () => {
    expect(INVALIDATIONS.choreCancelled).not.toContainEqual(['points'])
    expect(INVALIDATIONS.choreCancelledWithPenalty).toContainEqual(['points'])
  })

  it('template changes refresh every view that embeds template fields', () => {
    expect(INVALIDATIONS.templateChanged).toEqual(
      expect.arrayContaining([['templates'], ['assignments'], ['overdue'], ['calendar'], ['recurring-chores']]),
    )
  })

  it('a colour change refreshes every view that embeds the user colour', () => {
    expect(INVALIDATIONS.userColorChanged).toEqual(
      expect.arrayContaining([
        ['users'], ['auth', 'me'], ['assignments'], ['overdue'], ['calendar'],
        ['recurring-chores'], ['points'], ['games'],
      ]),
    )
  })

  it('never lists a key already covered by another key in the same row (prefix match)', () => {
    for (const [event, keys] of Object.entries(INVALIDATIONS)) {
      for (const key of keys) {
        const coveredBy = keys.find(
          (other) => other !== key && other.length < key.length && other.every((part, i) => part === key[i]),
        )
        expect(coveredBy, `${event}: ${JSON.stringify(key)} is redundant`).toBeUndefined()
      }
    }
  })
})

describe('announce', () => {
  it('invalidates each key of the event once', async () => {
    const queryClient = new QueryClient()
    const spy = vi.spyOn(queryClient, 'invalidateQueries')

    await announce(queryClient, 'choreCompleted')

    expect(spy).toHaveBeenCalledTimes(INVALIDATIONS.choreCompleted.length)
    for (const queryKey of INVALIDATIONS.choreCompleted) {
      expect(spy).toHaveBeenCalledWith({ queryKey })
    }
  })
})
