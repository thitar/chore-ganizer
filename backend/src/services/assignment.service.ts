import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { generateOccurrences } from './recurring.service'
import { notifyChoreAssigned, isNtfyConfigured, sendNtfy } from './notification.service'
import { dueSoonBody } from './notification.formatters'
import * as choreInstance from './chore-instance'

const TEMPLATE_SELECT = {
  select: { id: true, title: true, points: true, category: true, description: true },
} as const

export async function create(data: {
  choreTemplateId: number
  assignedToId: number
  dueDate: string
  notes?: string
}) {
  const template = await prisma.choreTemplate.findUnique({ where: { id: data.choreTemplateId } })
  if (!template) throw new AppError('Template not found', 404)

  const created = await prisma.choreAssignment.create({
    data: {
      choreTemplateId: data.choreTemplateId,
      assignedToId: data.assignedToId,
      dueDate: new Date(data.dueDate),
      notes: data.notes,
      status: 'PENDING',
    },
  })

  const enriched = await prisma.choreAssignment.findUnique({
    where: { id: created.id },
    include: {
      template: TEMPLATE_SELECT,
      assignedTo: { select: { id: true, name: true, color: true, ntfyTopic: true } },
    },
  })

  if (enriched) void notifyChoreAssigned(enriched)

  return enriched ?? created
}

export async function getAll(userId: number, role: string, fromStr?: string, toStr?: string) {
  let from: Date | undefined
  let to: Date | undefined
  if (fromStr && toStr) {
    from = new Date(fromStr)
    to = new Date(toStr)
  } else if (fromStr) {
    from = new Date(fromStr)
    to = new Date(from.getUTCFullYear(), from.getUTCMonth() + 1, 0)
  } else if (toStr) {
    to = new Date(toStr)
    from = new Date(to.getUTCFullYear(), to.getUTCMonth(), 1)
  }
  if (from && to) {
    await generateOccurrences(from, to)
  } else {
    const now = new Date()
    await generateOccurrences(
      new Date(now.getUTCFullYear(), now.getUTCMonth(), 1),
      new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
    )
  }

  const roleFilter = role === 'PARENT' ? {} : { assignedToId: userId }
  const dateFilter = from && to ? { dueDate: { gte: from, lte: to } } : {}
  const where = { ...roleFilter, ...dateFilter }

  const combined = (await choreInstance.list(where)).map(choreInstance.toDto)
  void notifyDueSoon(combined)
  return combined
}

export async function update(
  id: number,
  data: { assignedToId?: number; dueDate?: string }
) {
  const updateData: Record<string, unknown> = {}
  if (data.assignedToId !== undefined) updateData.assignedToId = data.assignedToId
  if (data.dueDate !== undefined) updateData.dueDate = new Date(data.dueDate)

  try {
    return await prisma.choreAssignment.update({ where: { id }, data: updateData })
  } catch (err: unknown) {
    if (isRecordNotFoundError(err)) {
      throw new AppError('Assignment not found', 404)
    }
    throw err
  }
}

export async function complete(assignmentId: number, userId: number, role: string) {
  return choreInstance.toDto(await choreInstance.complete({ id: assignmentId, type: 'REGULAR' }, { userId, role }))
}

export async function uncomplete(assignmentId: number) {
  return choreInstance.toDto(await choreInstance.uncomplete({ id: assignmentId, type: 'REGULAR' }))
}

export async function delete_(assignmentId: number) {
  const assignment = await prisma.choreAssignment.findUnique({ where: { id: assignmentId } })
  if (!assignment) throw new AppError('Assignment not found', 404)
  if (assignment.status === 'COMPLETED') throw new AppError('Cannot delete a completed assignment. Uncomplete it first.', 409)

  await prisma.choreAssignment.delete({ where: { id: assignmentId } })
  return { deleted: true }
}

export async function notifyDueSoon(
  items: Array<{
    id: number
    type: choreInstance.ChoreType
    dueDate: string
    status: string
    dueNotifiedAt: string | null
    assignedTo: { ntfyTopic: string | null } | null
    template: { title: string; points: number }
  }>
): Promise<Set<number>> {
  if (!isNtfyConfigured) return new Set()

  const today = new Date().toISOString().slice(0, 10)
  const dueItems = items.filter(
    (i) =>
      i.dueDate === today &&
      (i.status === 'PENDING' || i.status === 'PARTIALLY_COMPLETE') &&
      !i.dueNotifiedAt &&
      i.assignedTo?.ntfyTopic
  )

  if (dueItems.length === 0) return new Set()

  const notified = new Set<number>()

  for (const item of dueItems) {
    const topic = item.assignedTo!.ntfyTopic!
    const { title, body, priority, tags, click } = dueSoonBody({
      id: item.id,
      template: { title: item.template.title, points: item.template.points },
      dueDate: new Date(item.dueDate + 'T00:00:00Z'),
    })

    // Optimistic claim BEFORE the async network call: concurrent getAll()
    // calls can both see dueNotifiedAt: null, but only one wins the claim,
    // and only the winner sends.
    if (!(await choreInstance.markDueNotified({ id: item.id, type: item.type }))) continue

    const ok = await sendNtfy(topic, title, body, { priority, tags, click })
    if (ok) notified.add(item.id)
  }

  return notified
}

function isRecordNotFoundError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: string }).code === 'P2025'
  )
}
