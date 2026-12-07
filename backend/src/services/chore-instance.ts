import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { notifyParentsOfChoreCompletion } from './notification.service'
import { withLedger } from './points.ledger'

// Chore Instance: one assigned, dated chore, whether it was assigned once
// (ChoreAssignment, type REGULAR) or generated from a recurring chore
// (RecurringOccurrence, type RECURRING). This module is the only place that
// branches on the two tables: callers address an instance by {id, type} and
// get the same ChoreInstance shape back for both.
//
// It owns the instance lifecycle (complete, uncomplete, cancel, reschedule)
// and the dedup stamps (due/overdue notified, nudge cooldown). Two lifecycle
// limits are deliberate, not gaps: uncomplete and reschedule are REGULAR-only.
// PARTIALLY_COMPLETE stays inert (ADR-007).

export type ChoreType = 'REGULAR' | 'RECURRING'

export interface ChoreRef {
  id: number
  type: ChoreType
}

export interface ChoreTemplateSummary {
  id: number
  title: string
  points: number
  category: string | null
  description: string | null
}

export interface ChoreInstance {
  id: number
  type: ChoreType
  // null only for an occurrence whose recurring chore was deleted
  choreTemplateId: number | null
  assignedToId: number
  dueDate: Date
  status: string
  completedAt: Date | null
  cancelledAt: Date | null
  pointsAwarded: number | null
  penaltyPoints: number | null
  notes: string | null
  dueNotifiedAt: Date | null
  overdueNotifiedAt: Date | null
  lastNudgedAt: Date | null
  createdAt: Date
  template: ChoreTemplateSummary | null
  assignedTo: { id: number; name: string; color: string; ntfyTopic: string | null }
}

// What list() returns: orphaned occurrences (no template) are left out.
export type ListedChoreInstance = ChoreInstance & { template: ChoreTemplateSummary }

const hasTemplate = (i: ChoreInstance): i is ListedChoreInstance => i.template !== null

// Filter over the columns both tables share.
export interface ChoreWhere {
  assignedToId?: number
  status?: string | { in: string[] }
  dueDate?: { gte?: Date; lte?: Date; lt?: Date }
  dueNotifiedAt?: null
  overdueNotifiedAt?: null
}

type Db = Parameters<Parameters<typeof prisma.$transaction>[0]>[0] | typeof prisma

// Column writes and update conditions over the columns both tables share.
interface SharedUpdate {
  status?: string
  completedAt?: Date | null
  cancelledAt?: Date
  pointsAwarded?: number | null
  penaltyPoints?: number | null
  dueDate?: Date
  dueNotifiedAt?: Date | null
  overdueNotifiedAt?: Date | null
  lastNudgedAt?: Date | null
}
interface SharedCondition {
  id?: number
  status?: string | { notIn: string[] }
  dueNotifiedAt?: null
  overdueNotifiedAt?: null
  OR?: Array<{ lastNudgedAt: null | { lt: Date } }>
}

// One adapter per table, behind the seam above.
interface Adapter {
  noun: 'Assignment' | 'Occurrence'
  find(db: Db, id: number): Promise<ChoreInstance | null>
  findMany(where: ChoreWhere): Promise<ChoreInstance[]>
  updateMany(db: Db, where: SharedCondition, data: SharedUpdate): Promise<{ count: number }>
}

const TEMPLATE_SELECT = {
  select: { id: true, title: true, points: true, category: true, description: true },
} as const
const ASSIGNED_TO_SELECT = { select: { id: true, name: true, color: true, ntfyTopic: true } } as const

const ASSIGNMENT_INCLUDE = { template: TEMPLATE_SELECT, assignedTo: ASSIGNED_TO_SELECT } as const
const OCCURRENCE_INCLUDE = {
  chore: { select: { choreTemplateId: true, template: TEMPLATE_SELECT } },
  assignedTo: ASSIGNED_TO_SELECT,
} as const

type AssignmentRow = NonNullable<Awaited<ReturnType<typeof findAssignment>>>
type OccurrenceRow = NonNullable<Awaited<ReturnType<typeof findOccurrence>>>

function findAssignment(db: Db, id: number) {
  return db.choreAssignment.findUnique({ where: { id }, include: ASSIGNMENT_INCLUDE })
}
function findOccurrence(db: Db, id: number) {
  return db.recurringOccurrence.findUnique({ where: { id }, include: OCCURRENCE_INCLUDE })
}

function fromAssignment(a: AssignmentRow): ChoreInstance {
  return {
    id: a.id,
    type: 'REGULAR',
    choreTemplateId: a.choreTemplateId,
    assignedToId: a.assignedToId,
    dueDate: a.dueDate,
    status: a.status,
    completedAt: a.completedAt,
    cancelledAt: a.cancelledAt,
    pointsAwarded: a.pointsAwarded,
    penaltyPoints: a.penaltyPoints,
    notes: a.notes,
    dueNotifiedAt: a.dueNotifiedAt,
    overdueNotifiedAt: a.overdueNotifiedAt,
    lastNudgedAt: a.lastNudgedAt,
    createdAt: a.createdAt,
    template: a.template,
    assignedTo: a.assignedTo,
  }
}

function fromOccurrence(o: OccurrenceRow): ChoreInstance {
  return {
    id: o.id,
    type: 'RECURRING',
    choreTemplateId: o.chore?.choreTemplateId ?? null,
    assignedToId: o.assignedToId,
    dueDate: o.dueDate,
    status: o.status,
    completedAt: o.completedAt,
    cancelledAt: o.cancelledAt,
    pointsAwarded: o.pointsAwarded,
    penaltyPoints: o.penaltyPoints,
    notes: null,
    dueNotifiedAt: o.dueNotifiedAt,
    overdueNotifiedAt: o.overdueNotifiedAt,
    lastNudgedAt: o.lastNudgedAt,
    createdAt: o.createdAt,
    template: o.chore?.template ?? null,
    assignedTo: o.assignedTo,
  }
}

const adapters: Record<ChoreType, Adapter> = {
  REGULAR: {
    noun: 'Assignment',
    find: async (db, id) => {
      const row = await findAssignment(db, id)
      return row && fromAssignment(row)
    },
    findMany: async (where) =>
      (
        await prisma.choreAssignment.findMany({ where, include: ASSIGNMENT_INCLUDE, orderBy: { dueDate: 'asc' } })
      ).map(fromAssignment),
    updateMany: (db, where, data) => db.choreAssignment.updateMany({ where, data }),
  },
  RECURRING: {
    noun: 'Occurrence',
    find: async (db, id) => {
      const row = await findOccurrence(db, id)
      return row && fromOccurrence(row)
    },
    findMany: async (where) =>
      (
        await prisma.recurringOccurrence.findMany({ where, include: OCCURRENCE_INCLUDE, orderBy: { dueDate: 'asc' } })
      ).map(fromOccurrence),
    updateMany: (db, where, data) => db.recurringOccurrence.updateMany({ where, data }),
  },
}

const dueDay = (d: Date) => d.toISOString().split('T')[0]

async function loadOrThrow(ref: ChoreRef, db: Db = prisma): Promise<ChoreInstance> {
  const adapter = adapters[ref.type]
  const instance = await adapter.find(db, ref.id)
  if (!instance) throw new AppError(`${adapter.noun} not found`, 404)
  return instance
}

export function load(ref: ChoreRef): Promise<ChoreInstance | null> {
  return adapters[ref.type].find(prisma, ref.id)
}

// Instances from both tables matching `where`, sorted by due day. Occurrences
// whose recurring chore was deleted are left out: they have no template.
export async function list(where: ChoreWhere): Promise<ListedChoreInstance[]> {
  const [regular, recurring] = await Promise.all([
    adapters.REGULAR.findMany(where),
    adapters.RECURRING.findMany(where),
  ])
  return [...regular, ...recurring].filter(hasTemplate).sort((a, b) =>
    dueDay(a.dueDate).localeCompare(dueDay(b.dueDate))
  )
}

export async function complete(ref: ChoreRef, actor: { userId: number; role: string }): Promise<ChoreInstance> {
  const { noun } = adapters[ref.type]
  const instance = await loadOrThrow(ref)
  if (instance.assignedToId !== actor.userId && actor.role !== 'PARENT') {
    throw new AppError(`You can only complete your own ${noun.toLowerCase()}s`, 403)
  }
  if (instance.status === 'COMPLETED') throw new AppError(`${noun} is already completed`, 409)
  if (instance.status === 'CANCELLED') throw new AppError(`${noun} is cancelled and cannot be completed`, 409)
  const template = instance.template
  if (!template) throw new AppError('Recurring chore not found', 404)

  const completed = await withLedger(async (tx, ledger) => {
    // Guarded write: of two concurrent completions, only one matches here,
    // so the chore can't be paid out twice.
    const { count } = await adapters[ref.type].updateMany(
      tx,
      { id: ref.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      { status: 'COMPLETED', completedAt: new Date(), pointsAwarded: template.points }
    )
    if (count === 0) throw new AppError(`${noun} is already completed`, 409)
    await ledger.record({ userId: instance.assignedToId, amount: template.points, type: 'EARNED', reason: template.title })
    return loadOrThrow(ref, tx)
  })

  void notifyParentsOfChoreCompletion({ id: completed.id, template, dueDate: completed.dueDate })
  return completed
}

export async function uncomplete(ref: ChoreRef): Promise<ChoreInstance> {
  if (ref.type !== 'REGULAR') throw new AppError('Only regular chores can be uncompleted', 400)
  const instance = await loadOrThrow(ref)
  if (instance.status !== 'COMPLETED') throw new AppError(`${adapters[ref.type].noun} is not completed`, 409)

  return withLedger(async (tx, ledger) => {
    const { count } = await adapters[ref.type].updateMany(
      tx,
      { id: ref.id, status: 'COMPLETED' },
      { status: 'PENDING', completedAt: null, pointsAwarded: null }
    )
    if (count === 0) throw new AppError(`${adapters[ref.type].noun} is not completed`, 409)
    await ledger.record({
      userId: instance.assignedToId,
      amount: -(instance.pointsAwarded ?? 0),
      type: 'REVERSED',
      reason: instance.template?.title ?? 'Unknown',
    })
    return loadOrThrow(ref, tx)
  })
}

export async function cancel(ref: ChoreRef, penalty: number): Promise<ChoreInstance> {
  const instance = await loadOrThrow(ref)
  if (instance.status !== 'PENDING') throw new AppError('Only pending chores can be cancelled', 409)

  return withLedger(async (tx, ledger) => {
    const { count } = await adapters[ref.type].updateMany(
      tx,
      { id: ref.id, status: 'PENDING' },
      { status: 'CANCELLED', cancelledAt: new Date(), penaltyPoints: penalty > 0 ? penalty : null }
    )
    if (count === 0) throw new AppError('Only pending chores can be cancelled', 409)
    if (penalty > 0) {
      await ledger.record({
        userId: instance.assignedToId,
        amount: -penalty,
        type: 'PENALTY',
        reason: `Overdue: ${instance.template?.title ?? 'Unknown'}`,
      })
    }
    return loadOrThrow(ref, tx)
  })
}

export async function reschedule(ref: ChoreRef, dueDate: Date): Promise<ChoreInstance> {
  if (ref.type !== 'REGULAR') throw new AppError('Only regular chores can be rescheduled', 400)
  const instance = await loadOrThrow(ref)
  if (instance.status !== 'PENDING') throw new AppError('Only pending chores can be rescheduled', 409)

  const { count } = await adapters[ref.type].updateMany(
    prisma,
    { id: ref.id, status: 'PENDING' },
    { dueDate, dueNotifiedAt: null, overdueNotifiedAt: null }
  )
  if (count === 0) throw new AppError('Only pending chores can be rescheduled', 409)
  return loadOrThrow(ref)
}

// Dedup stamps. Each claims the stamp only if it is still unset, so two
// concurrent senders can't both win; the return value says whether this call did.
export async function markDueNotified(ref: ChoreRef, at = new Date()): Promise<boolean> {
  const { count } = await adapters[ref.type].updateMany(
    prisma,
    { id: ref.id, dueNotifiedAt: null },
    { dueNotifiedAt: at }
  )
  return count > 0
}

export async function markOverdueNotified(ref: ChoreRef, at = new Date()): Promise<boolean> {
  const { count } = await adapters[ref.type].updateMany(
    prisma,
    { id: ref.id, overdueNotifiedAt: null },
    { overdueNotifiedAt: at }
  )
  return count > 0
}

// Claims the nudge cooldown: wins only for a PENDING chore not nudged since `cutoff`.
export async function claimNudge(ref: ChoreRef, cutoff: Date, at = new Date()): Promise<boolean> {
  const { count } = await adapters[ref.type].updateMany(
    prisma,
    { id: ref.id, status: 'PENDING', OR: [{ lastNudgedAt: null }, { lastNudgedAt: { lt: cutoff } }] },
    { lastNudgedAt: at }
  )
  return count > 0
}

// Undoes a claimNudge whose push failed, so the parent can retry at once.
export async function releaseNudge(ref: ChoreRef, previous: Date | null): Promise<void> {
  await adapters[ref.type].updateMany(prisma, { id: ref.id }, { lastNudgedAt: previous })
}

export function toDto<T extends ChoreInstance>(instance: T) {
  return {
    id: instance.id,
    type: instance.type,
    choreTemplateId: instance.choreTemplateId,
    assignedToId: instance.assignedToId,
    dueDate: dueDay(instance.dueDate),
    status: instance.status,
    completedAt: instance.completedAt?.toISOString() ?? null,
    cancelledAt: instance.cancelledAt?.toISOString() ?? null,
    pointsAwarded: instance.pointsAwarded,
    penaltyPoints: instance.penaltyPoints,
    notes: instance.notes,
    dueNotifiedAt: instance.dueNotifiedAt?.toISOString() ?? null,
    overdueNotifiedAt: instance.overdueNotifiedAt?.toISOString() ?? null,
    createdAt: instance.createdAt.toISOString(),
    template: instance.template as T['template'],
    assignedTo: instance.assignedTo,
  }
}

export type ChoreInstanceDto = ReturnType<typeof toDto>
