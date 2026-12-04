jest.mock('../../config/notifications', () => ({
  isNtfyConfigured: true,
  getNtfyConfig: jest.fn(),
  getOverdueConfig: jest.fn(() => ({ timezone: 'Europe/Oslo', hour: 8, minute: 0 })),
}))

jest.mock('../../config/prisma', () => ({
  prisma: {
    choreAssignment: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    recurringOccurrence: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    pointLog: { create: jest.fn() },
    $transaction: jest.fn(),
  },
}))

const { prisma } = require('../../config/prisma')

let overdueService: typeof import('../../services/overdue.service')

beforeEach(() => {
  jest.clearAllMocks()
  prisma.$transaction.mockImplementation((cb: (tx: typeof prisma) => unknown) => cb(prisma))
  delete require.cache[require.resolve('../../services/overdue.service')]
  overdueService = require('../../services/overdue.service')
})

describe('overdueService.listOverdue', () => {
  it('queries both tables for PENDING before today and returns combined sorted shape', async () => {
    const assignment = {
      id: 1, choreTemplateId: 1, assignedToId: 3, dueDate: new Date('2026-07-05T00:00:00Z'),
      status: 'PENDING', dueNotifiedAt: null, overdueNotifiedAt: null, cancelledAt: null,
      completedAt: null, pointsAwarded: null, notes: null, createdAt: new Date('2026-06-01'),
      template: { id: 1, title: 'Wash Dishes', points: 10, category: 'kitchen' },
      assignedTo: { id: 3, name: 'Alice', color: '#10B981', ntfyTopic: null },
    }
    const occurrence = {
      id: 10, recurringChoreId: 5, assignedToId: 3, dueDate: new Date('2026-07-01T00:00:00Z'),
      status: 'PENDING', dueNotifiedAt: null, overdueNotifiedAt: null, cancelledAt: null,
      completedAt: null, pointsAwarded: null, createdAt: new Date('2026-06-01'),
      chore: {
        id: 5, choreTemplateId: 2,
        template: { id: 2, title: 'Sweep Floor', points: 5, category: 'kitchen' },
      },
      assignedTo: { id: 3, name: 'Alice', color: '#10B981', ntfyTopic: null },
    }
    prisma.choreAssignment.findMany.mockResolvedValue([assignment])
    prisma.recurringOccurrence.findMany.mockResolvedValue([occurrence])

    const result = await overdueService.listOverdue()

    expect(prisma.choreAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'PENDING', dueDate: { lt: expect.any(Date) } } })
    )
    expect(prisma.recurringOccurrence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'PENDING', dueDate: { lt: expect.any(Date) } } })
    )
    expect(result).toHaveLength(2)
    expect(result.map((r) => r.dueDate)).toEqual(['2026-07-01', '2026-07-05'])
    expect(result[0]).toMatchObject({ id: 10, type: 'RECURRING' })
    expect(result[1]).toMatchObject({ id: 1, type: 'REGULAR' })
    expect(result[0].dueDate).toBe('2026-07-01')
    expect(result[1].dueDate).toBe('2026-07-05')
  })

  it('uses the NOTIFY_TIMEZONE start-of-day as the overdue boundary, not UTC', async () => {
    prisma.choreAssignment.findMany.mockResolvedValue([])
    prisma.recurringOccurrence.findMany.mockResolvedValue([])

    // 2026-07-05T20:00:00Z is 22:00 local on 2026-07-05 in Europe/Oslo (UTC+2).
    await overdueService.listOverdue(new Date('2026-07-05T20:00:00Z'))

    // Start of 2026-07-05 in Europe/Oslo is 2026-07-04T22:00:00Z, not 2026-07-05T00:00:00Z.
    expect(prisma.choreAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dueDate: { lt: new Date('2026-07-04T22:00:00Z') } }),
      })
    )
    expect(prisma.recurringOccurrence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dueDate: { lt: new Date('2026-07-04T22:00:00Z') } }),
      })
    )
  })
})

describe('overdueService.cancel', () => {
  it('throws 400 when penalty is negative', async () => {
    await expect(overdueService.cancel({ id: 1, type: 'REGULAR', penalty: -1 })).rejects.toMatchObject({ statusCode: 400 })
    expect(prisma.choreAssignment.updateMany).not.toHaveBeenCalled()
    expect(prisma.recurringOccurrence.updateMany).not.toHaveBeenCalled()
    expect(prisma.pointLog.create).not.toHaveBeenCalled()
  })
})
