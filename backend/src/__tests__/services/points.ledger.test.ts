jest.mock('../../services/gamification.service', () => ({ awardBadges: jest.fn() }))
jest.mock('../../config/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    pointLog: { create: jest.fn() },
    user: { update: jest.fn() },
  },
}))

import { prisma } from '../../config/prisma'
import { awardBadges } from '../../services/gamification.service'
import { withLedger } from '../../services/points.ledger'

const mockPrisma = prisma as unknown as {
  $transaction: jest.Mock
  pointLog: { create: jest.Mock }
  user: { update: jest.Mock }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockPrisma.$transaction.mockImplementation((cb: (tx: typeof prisma) => unknown) => cb(prisma))
  mockPrisma.pointLog.create.mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data }))
})

describe('withLedger', () => {
  it('writes the PointLog and increments lifetimePoints for a positive entry, then awards badges', async () => {
    const log = await withLedger((_tx, ledger) =>
      ledger.record({ userId: 7, amount: 15, type: 'ADJUSTMENT', reason: 'Bonus' })
    )

    expect(log).toMatchObject({ userId: 7, amount: 15, type: 'ADJUSTMENT', reason: 'Bonus' })
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { lifetimePoints: { increment: 15 } },
    })
    expect(awardBadges).toHaveBeenCalledWith(7)
  })

  it('never touches lifetimePoints or badges for negative entries', async () => {
    await withLedger(async (_tx, ledger) => {
      await ledger.record({ userId: 7, amount: -5, type: 'PENALTY', reason: 'Overdue: Dishes' })
      await ledger.record({ userId: 7, amount: -10, type: 'REVERSED', reason: 'Dishes' })
    })

    expect(mockPrisma.pointLog.create).toHaveBeenCalledTimes(2)
    expect(mockPrisma.user.update).not.toHaveBeenCalled()
    expect(awardBadges).not.toHaveBeenCalled()
  })

  it('evaluates badges for a 0-point completion (completion-count badges) without touching the cache', async () => {
    await withLedger((_tx, ledger) =>
      ledger.record({ userId: 3, amount: 0, type: 'EARNED', reason: 'Free chore' })
    )

    expect(mockPrisma.user.update).not.toHaveBeenCalled()
    expect(awardBadges).toHaveBeenCalledWith(3)
  })

  it('awards badges once per credited user, only after the transaction commits', async () => {
    const order: string[] = []
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => unknown) => {
      const result = await cb(prisma)
      order.push('commit')
      return result
    })
    ;(awardBadges as jest.Mock).mockImplementation(() => {
      order.push('awardBadges')
    })

    await withLedger(async (_tx, ledger) => {
      await ledger.record({ userId: 4, amount: 5, type: 'EARNED', reason: 'A' })
      await ledger.record({ userId: 4, amount: 5, type: 'ADJUSTMENT', reason: 'B' })
    })

    expect(order).toEqual(['commit', 'awardBadges'])
  })

  it('awards nothing when the transaction rolls back', async () => {
    await expect(
      withLedger(async (_tx, ledger) => {
        await ledger.record({ userId: 4, amount: 5, type: 'EARNED', reason: 'A' })
        throw new Error('conflict')
      })
    ).rejects.toThrow('conflict')

    expect(awardBadges).not.toHaveBeenCalled()
  })
})
