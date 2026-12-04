jest.mock('../../services/gamification.service', () => ({ awardBadges: jest.fn() }))
jest.mock('../../services/notification.service', () => ({ notifyParentsOfChoreCompletion: jest.fn() }))
jest.mock('../../config/prisma', () => {
  const table = () => ({ findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() })
  return {
    prisma: {
      choreAssignment: table(),
      recurringOccurrence: table(),
      pointLog: { create: jest.fn() },
      user: { update: jest.fn() },
      $transaction: jest.fn(),
    },
  }
})

import { prisma } from '../../config/prisma'
import { notifyParentsOfChoreCompletion } from '../../services/notification.service'
import * as choreInstance from '../../services/chore-instance'

const db = prisma as unknown as {
  choreAssignment: Record<'findUnique' | 'findMany' | 'update' | 'updateMany', jest.Mock>
  recurringOccurrence: Record<'findUnique' | 'findMany' | 'update' | 'updateMany', jest.Mock>
  pointLog: { create: jest.Mock }
  user: { update: jest.Mock }
  $transaction: jest.Mock
}

const template = { id: 4, title: 'Dishes', points: 10, category: 'kitchen', description: null }
const assignedTo = { id: 3, name: 'Alice', color: '#10B981', ntfyTopic: 'alice' }
const common = {
  assignedToId: 3,
  dueDate: new Date('2026-07-05T00:00:00Z'),
  status: 'PENDING',
  completedAt: null,
  cancelledAt: null,
  pointsAwarded: null,
  penaltyPoints: null,
  dueNotifiedAt: null,
  overdueNotifiedAt: null,
  lastNudgedAt: null,
  createdAt: new Date('2026-06-01T00:00:00Z'),
  assignedTo,
}
const assignmentRow = (over: object = {}) => ({ id: 1, choreTemplateId: 4, notes: 'note', template, ...common, ...over })
const occurrenceRow = (over: object = {}) => ({
  id: 2,
  recurringChoreId: 9,
  chore: { choreTemplateId: 4, template },
  ...common,
  ...over,
})

const REGULAR = { id: 1, type: 'REGULAR' as const }
const RECURRING = { id: 2, type: 'RECURRING' as const }
const child = { userId: 3, role: 'CHILD' }

beforeEach(() => {
  jest.resetAllMocks()
  db.$transaction.mockImplementation((cb: (tx: typeof prisma) => unknown) => cb(prisma))
  db.pointLog.create.mockImplementation(({ data }) => Promise.resolve({ id: 99, ...data }))
  for (const t of [db.choreAssignment, db.recurringOccurrence]) t.updateMany.mockResolvedValue({ count: 1 })
})

describe('load', () => {
  it('maps an assignment and an occurrence to the same ChoreInstance shape', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow())
    db.recurringOccurrence.findUnique.mockResolvedValue(occurrenceRow())

    const a = await choreInstance.load(REGULAR)
    const o = await choreInstance.load(RECURRING)

    expect(a).toMatchObject({ id: 1, type: 'REGULAR', choreTemplateId: 4, notes: 'note', template, assignedTo })
    expect(o).toMatchObject({ id: 2, type: 'RECURRING', choreTemplateId: 4, notes: null, template, assignedTo })
  })

  it('returns null when the row is missing, and a null template for an orphaned occurrence', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(null)
    db.recurringOccurrence.findUnique.mockResolvedValue(occurrenceRow({ chore: null }))

    expect(await choreInstance.load(REGULAR)).toBeNull()
    expect(await choreInstance.load(RECURRING)).toMatchObject({ template: null, choreTemplateId: null })
  })
})

describe('list', () => {
  it('queries both tables with the same filter, drops orphaned occurrences and sorts by due day', async () => {
    db.choreAssignment.findMany.mockResolvedValue([assignmentRow({ dueDate: new Date('2026-07-06T00:00:00Z') })])
    db.recurringOccurrence.findMany.mockResolvedValue([
      occurrenceRow({ dueDate: new Date('2026-07-05T00:00:00Z') }),
      occurrenceRow({ id: 3, chore: null }),
    ])
    const where = { status: 'PENDING', assignedToId: 3 }

    const items = await choreInstance.list(where)

    expect(db.choreAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }))
    expect(db.recurringOccurrence.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }))
    expect(items.map((i) => `${i.type}:${i.id}`)).toEqual(['RECURRING:2', 'REGULAR:1'])
  })

  it('selects the template description for both tables', async () => {
    db.choreAssignment.findMany.mockResolvedValue([])
    db.recurringOccurrence.findMany.mockResolvedValue([])
    await choreInstance.list({})
    const description = expect.objectContaining({ select: expect.objectContaining({ description: true }) })
    expect(db.choreAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ include: expect.objectContaining({ template: description }) })
    )
    expect(db.recurringOccurrence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          chore: expect.objectContaining({ select: expect.objectContaining({ template: description }) }),
        }),
      })
    )
  })
})

describe('complete', () => {
  it.each([
    [REGULAR, assignmentRow],
    [RECURRING, occurrenceRow],
  ] as const)('%o: marks COMPLETED, records an EARNED entry and notifies parents', async (ref, row) => {
    const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
    table.findUnique
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: 'COMPLETED', pointsAwarded: 10, completedAt: new Date() }))

    const done = await choreInstance.complete(ref, child)

    expect(table.updateMany).toHaveBeenCalledWith({
      where: { id: ref.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      data: { status: 'COMPLETED', completedAt: expect.any(Date), pointsAwarded: 10 },
    })
    expect(db.pointLog.create).toHaveBeenCalledWith({
      data: { userId: 3, amount: 10, type: 'EARNED', reason: 'Dishes' },
    })
    expect(done).toMatchObject({ id: ref.id, type: ref.type, status: 'COMPLETED', pointsAwarded: 10 })
    expect(notifyParentsOfChoreCompletion).toHaveBeenCalledWith({ id: ref.id, template, dueDate: common.dueDate })
  })

  it.each([
    [REGULAR, 'Assignment not found'],
    [RECURRING, 'Occurrence not found'],
  ] as const)('%o: 404 with the per-type message when missing', async (ref, message) => {
    await expect(choreInstance.complete(ref, child)).rejects.toMatchObject({ statusCode: 404, message })
  })

  it.each([
    [REGULAR, assignmentRow, 'You can only complete your own assignments'],
    [RECURRING, occurrenceRow, 'You can only complete your own occurrences'],
  ] as const)("%o: 403 when a child completes someone else's chore", async (ref, row, message) => {
    const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
    table.findUnique.mockResolvedValue(row({ assignedToId: 8 }))
    await expect(choreInstance.complete(ref, child)).rejects.toMatchObject({ statusCode: 403, message })
  })

  it('lets a parent complete anyone\'s chore', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow({ assignedToId: 8 }))
    await choreInstance.complete(REGULAR, { userId: 1, role: 'PARENT' })
    expect(db.pointLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 8 }) })
  })

  it.each([
    ['COMPLETED', 'Assignment is already completed'],
    ['CANCELLED', 'Assignment is cancelled and cannot be completed'],
  ])('409 when the chore is %s', async (status, message) => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow({ status }))
    await expect(choreInstance.complete(REGULAR, child)).rejects.toMatchObject({ statusCode: 409, message })
    expect(db.pointLog.create).not.toHaveBeenCalled()
  })

  it.each([
    [REGULAR, assignmentRow, 'Assignment is already completed'],
    [RECURRING, occurrenceRow, 'Occurrence is already completed'],
  ] as const)(
    '%o: 409 and no EARNED entry when a concurrent request completed it first (lost race)',
    async (ref, row, message) => {
      const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
      table.findUnique.mockResolvedValue(row())
      table.updateMany.mockResolvedValue({ count: 0 })

      await expect(choreInstance.complete(ref, child)).rejects.toMatchObject({ statusCode: 409, message })
      expect(db.pointLog.create).not.toHaveBeenCalled()
      expect(notifyParentsOfChoreCompletion).not.toHaveBeenCalled()
    }
  )

  it('404 "Recurring chore not found" for an orphaned occurrence', async () => {
    db.recurringOccurrence.findUnique.mockResolvedValue(occurrenceRow({ chore: null }))
    await expect(choreInstance.complete(RECURRING, child)).rejects.toMatchObject({
      statusCode: 404,
      message: 'Recurring chore not found',
    })
  })
})

describe('uncomplete', () => {
  it('reverts a completed assignment and records a REVERSED entry', async () => {
    db.choreAssignment.findUnique
      .mockResolvedValueOnce(assignmentRow({ status: 'COMPLETED', pointsAwarded: 10 }))
      .mockResolvedValueOnce(assignmentRow())

    const reverted = await choreInstance.uncomplete(REGULAR)

    expect(db.choreAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: 1, status: 'COMPLETED' },
      data: { status: 'PENDING', completedAt: null, pointsAwarded: null },
    })
    expect(db.pointLog.create).toHaveBeenCalledWith({
      data: { userId: 3, amount: -10, type: 'REVERSED', reason: 'Dishes' },
    })
    expect(reverted.status).toBe('PENDING')
  })

  it('409 and no REVERSED entry when a concurrent request uncompleted it first (lost race)', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow({ status: 'COMPLETED', pointsAwarded: 10 }))
    db.choreAssignment.updateMany.mockResolvedValue({ count: 0 })

    await expect(choreInstance.uncomplete(REGULAR)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Assignment is not completed',
    })
    expect(db.pointLog.create).not.toHaveBeenCalled()
  })

  it('409 when the assignment is not completed', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow())
    await expect(choreInstance.uncomplete(REGULAR)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Assignment is not completed',
    })
  })

  it('is not supported for recurring occurrences', async () => {
    await expect(choreInstance.uncomplete(RECURRING)).rejects.toMatchObject({ statusCode: 400 })
    expect(db.recurringOccurrence.findUnique).not.toHaveBeenCalled()
  })
})

describe('cancel', () => {
  it.each([REGULAR, RECURRING])('%o: guards on PENDING, records the penalty and returns penaltyPoints', async (ref) => {
    const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
    const row = ref.type === 'REGULAR' ? assignmentRow : occurrenceRow
    table.findUnique
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: 'CANCELLED', penaltyPoints: 3, cancelledAt: new Date() }))

    const cancelled = await choreInstance.cancel(ref, 3)

    expect(table.updateMany).toHaveBeenCalledWith({
      where: { id: ref.id, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelledAt: expect.any(Date), penaltyPoints: 3 },
    })
    expect(db.pointLog.create).toHaveBeenCalledWith({
      data: { userId: 3, amount: -3, type: 'PENALTY', reason: 'Overdue: Dishes' },
    })
    expect(cancelled).toMatchObject({ status: 'CANCELLED', penaltyPoints: 3 })
  })

  it('writes no entry for a 0 penalty', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow())
    await choreInstance.cancel(REGULAR, 0)
    expect(db.choreAssignment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ penaltyPoints: null }) })
    )
    expect(db.pointLog.create).not.toHaveBeenCalled()
  })

  it('still cancels an orphaned occurrence, with an "Unknown" penalty reason', async () => {
    db.recurringOccurrence.findUnique.mockResolvedValue(occurrenceRow({ chore: null }))
    await choreInstance.cancel(RECURRING, 2)
    expect(db.pointLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ reason: 'Overdue: Unknown' }) })
  })

  it.each([
    [REGULAR, 'Assignment not found'],
    [RECURRING, 'Occurrence not found'],
  ] as const)('%o: 404 with the per-type message when missing', async (ref, message) => {
    await expect(choreInstance.cancel(ref, 0)).rejects.toMatchObject({ statusCode: 404, message })
  })

  it.each([
    [REGULAR, assignmentRow],
    [RECURRING, occurrenceRow],
  ] as const)('%o: 409 when the chore is not PENDING', async (ref, row) => {
    const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
    table.findUnique.mockResolvedValue(row({ status: 'COMPLETED' }))
    await expect(choreInstance.cancel(ref, 3)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Only pending chores can be cancelled',
    })
    expect(table.updateMany).not.toHaveBeenCalled()
  })

  it('409 and no entry when the chore stopped being PENDING before the write (lost race)', async () => {
    db.recurringOccurrence.findUnique.mockResolvedValue(occurrenceRow())
    db.recurringOccurrence.updateMany.mockResolvedValue({ count: 0 })
    await expect(choreInstance.cancel(RECURRING, 3)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Only pending chores can be cancelled',
    })
    expect(db.pointLog.create).not.toHaveBeenCalled()
  })
})

describe('reschedule', () => {
  it('moves the due date and clears both notification flags', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow())
    const dueDate = new Date('2026-08-20T00:00:00Z')
    await choreInstance.reschedule(REGULAR, dueDate)
    expect(db.choreAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: 1, status: 'PENDING' },
      data: { dueDate, dueNotifiedAt: null, overdueNotifiedAt: null },
    })
  })

  it('404 when the assignment is missing', async () => {
    await expect(choreInstance.reschedule(REGULAR, new Date())).rejects.toMatchObject({
      statusCode: 404,
      message: 'Assignment not found',
    })
  })

  it('409 when not PENDING, before or at write time (lost race)', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow({ status: 'COMPLETED' }))
    await expect(choreInstance.reschedule(REGULAR, new Date())).rejects.toMatchObject({ statusCode: 409 })
    expect(db.choreAssignment.updateMany).not.toHaveBeenCalled()

    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow())
    db.choreAssignment.updateMany.mockResolvedValue({ count: 0 })
    await expect(choreInstance.reschedule(REGULAR, new Date())).rejects.toMatchObject({
      statusCode: 409,
      message: 'Only pending chores can be rescheduled',
    })
  })

  it('rejects recurring occurrences with 400', async () => {
    await expect(choreInstance.reschedule(RECURRING, new Date())).rejects.toMatchObject({
      statusCode: 400,
      message: 'Only regular chores can be rescheduled',
    })
  })
})

describe('notification and nudge stamps', () => {
  it.each([REGULAR, RECURRING])('%o: markDueNotified / markOverdueNotified only claim an unset flag', async (ref) => {
    const table = ref.type === 'REGULAR' ? db.choreAssignment : db.recurringOccurrence
    const at = new Date()
    expect(await choreInstance.markDueNotified(ref, at)).toBe(true)
    expect(table.updateMany).toHaveBeenCalledWith({ where: { id: ref.id, dueNotifiedAt: null }, data: { dueNotifiedAt: at } })
    table.updateMany.mockResolvedValueOnce({ count: 0 })
    expect(await choreInstance.markOverdueNotified(ref, at)).toBe(false)
    expect(table.updateMany).toHaveBeenCalledWith({
      where: { id: ref.id, overdueNotifiedAt: null },
      data: { overdueNotifiedAt: at },
    })
  })

  it('claimNudge only wins for a PENDING chore outside the cooldown; releaseNudge restores the old stamp', async () => {
    const cutoff = new Date('2026-07-05T10:00:00Z')
    const at = new Date('2026-07-05T10:15:00Z')
    expect(await choreInstance.claimNudge(RECURRING, cutoff, at)).toBe(true)
    expect(db.recurringOccurrence.updateMany).toHaveBeenCalledWith({
      where: { id: 2, status: 'PENDING', OR: [{ lastNudgedAt: null }, { lastNudgedAt: { lt: cutoff } }] },
      data: { lastNudgedAt: at },
    })
    await choreInstance.releaseNudge(RECURRING, null)
    expect(db.recurringOccurrence.updateMany).toHaveBeenLastCalledWith({ where: { id: 2 }, data: { lastNudgedAt: null } })
  })
})

describe('toDto', () => {
  it('serializes dates, with dueDate as a calendar day', async () => {
    db.choreAssignment.findUnique.mockResolvedValue(assignmentRow({ penaltyPoints: 2 }))
    const dto = choreInstance.toDto((await choreInstance.load(REGULAR))!)
    expect(dto).toEqual({
      id: 1,
      type: 'REGULAR',
      choreTemplateId: 4,
      assignedToId: 3,
      dueDate: '2026-07-05',
      status: 'PENDING',
      completedAt: null,
      cancelledAt: null,
      pointsAwarded: null,
      penaltyPoints: 2,
      notes: 'note',
      dueNotifiedAt: null,
      overdueNotifiedAt: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      template,
      assignedTo,
    })
  })
})
