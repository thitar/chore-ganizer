jest.mock('../../config/notifications', () => ({
  isNtfyConfigured: true,
  getNtfyConfig: jest.fn(() => ({ baseUrl: 'https://ntfy.example.com' })),
  getOverdueConfig: jest.fn(() => ({ timezone: 'Europe/Oslo', hour: 8, minute: 0 })),
}))

jest.mock('../../config/prisma', () => ({
  prisma: {
    choreAssignment: { findMany: jest.fn(), updateMany: jest.fn() },
    recurringOccurrence: { findMany: jest.fn(), updateMany: jest.fn(), createMany: jest.fn() },
    recurringChore: { findMany: jest.fn() },
  },
}))

const { prisma } = require('../../config/prisma')

let notifyDueSoon: typeof import('../../services/due-soon.notification.service').notifyDueSoon
let fetchSpy: jest.SpyInstance

// 2026-08-03 in Oslo (CEST, UTC+2).
const AFTER_SEND_TIME = new Date('2026-08-03T06:00:00Z') // 08:00 local
const BEFORE_SEND_TIME = new Date('2026-08-03T05:59:00Z') // 07:59 local
const TODAY = new Date('2026-08-03T00:00:00Z')
const TOMORROW = new Date('2026-08-04T00:00:00Z')

const REGULAR = {
  id: 1, dueDate: TODAY, status: 'PENDING', dueNotifiedAt: null,
  assignedTo: { ntfyTopic: 'alice-topic' },
  template: { title: 'Wash Dishes', points: 10 },
}
const RECURRING = {
  id: 7, dueDate: TODAY, status: 'PARTIALLY_COMPLETE', dueNotifiedAt: null,
  assignedTo: { ntfyTopic: 'bob-topic' },
  chore: { template: { title: 'Sweep Floor', points: 5 } },
}

beforeEach(() => {
  jest.clearAllMocks()
  fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response())
  prisma.recurringChore.findMany.mockResolvedValue([])
  prisma.choreAssignment.findMany.mockResolvedValue([REGULAR])
  prisma.recurringOccurrence.findMany.mockResolvedValue([RECURRING])
  prisma.choreAssignment.updateMany.mockResolvedValue({ count: 1 })
  prisma.recurringOccurrence.updateMany.mockResolvedValue({ count: 1 })
  delete require.cache[require.resolve('../../services/due-soon.notification.service')]
  notifyDueSoon = require('../../services/due-soon.notification.service').notifyDueSoon
})

afterEach(() => {
  fetchSpy.mockRestore()
})

describe('notifyDueSoon', () => {
  it('sends nothing before the send time', async () => {
    await notifyDueSoon(BEFORE_SEND_TIME)

    expect(prisma.choreAssignment.findMany).not.toHaveBeenCalled()
    expect(prisma.choreAssignment.updateMany).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('sends one push per open chore due today in NOTIFY_TIMEZONE after the send time', async () => {
    await notifyDueSoon(AFTER_SEND_TIME)

    const where = {
      status: { in: ['PENDING', 'PARTIALLY_COMPLETE'] },
      dueNotifiedAt: null,
      dueDate: { gte: TODAY, lt: TOMORROW },
    }
    expect(prisma.choreAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }))
    expect(prisma.recurringOccurrence.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }))

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://ntfy.example.com/alice-topic',
      expect.objectContaining({
        method: 'POST',
        body: 'Wash Dishes — 10 pts, due today',
        headers: expect.objectContaining({ Priority: '4', Tags: 'warning,alarm_clock' }),
      })
    )
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://ntfy.example.com/bob-topic',
      expect.objectContaining({ body: 'Sweep Floor — 5 pts, due today' })
    )
    expect(prisma.choreAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: 1, dueNotifiedAt: null },
      data: { dueNotifiedAt: AFTER_SEND_TIME },
    })
    expect(prisma.recurringOccurrence.updateMany).toHaveBeenCalledWith({
      where: { id: 7, dueNotifiedAt: null },
      data: { dueNotifiedAt: AFTER_SEND_TIME },
    })
  })

  it('uses the local date, not the UTC one, just after local midnight', async () => {
    // 2026-08-03T22:30Z is 00:30 on 2026-08-04 in Oslo — before the send time.
    await notifyDueSoon(new Date('2026-08-03T22:30:00Z'))
    expect(fetchSpy).not.toHaveBeenCalled()

    // 2026-08-04T06:00Z is 08:00 on 2026-08-04 in Oslo.
    await notifyDueSoon(new Date('2026-08-04T06:00:00Z'))
    expect(prisma.choreAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dueDate: { gte: TOMORROW, lt: new Date('2026-08-05T00:00:00Z') },
        }),
      })
    )
  })

  it('does not send again on the next sweep once the stamp is claimed', async () => {
    await notifyDueSoon(AFTER_SEND_TIME)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    // Next sweep: the stamped chores no longer match `dueNotifiedAt: null`.
    prisma.choreAssignment.findMany.mockResolvedValue([])
    prisma.recurringOccurrence.findMany.mockResolvedValue([])
    await notifyDueSoon(new Date('2026-08-03T06:05:00Z'))

    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('does not send when another sweep already claimed the stamp', async () => {
    prisma.choreAssignment.updateMany.mockResolvedValue({ count: 0 })
    prisma.recurringOccurrence.updateMany.mockResolvedValue({ count: 0 })

    await notifyDueSoon(AFTER_SEND_TIME)

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('skips assignees without an ntfy topic and does not stamp them', async () => {
    prisma.choreAssignment.findMany.mockResolvedValue([{ ...REGULAR, assignedTo: { ntfyTopic: null } }])
    prisma.recurringOccurrence.findMany.mockResolvedValue([])

    await notifyDueSoon(AFTER_SEND_TIME)

    expect(prisma.choreAssignment.updateMany).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("creates today's recurring occurrences before querying", async () => {
    prisma.recurringChore.findMany.mockResolvedValue([])
    await notifyDueSoon(AFTER_SEND_TIME)
    expect(prisma.recurringChore.findMany).toHaveBeenCalled()
  })
})
