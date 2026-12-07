import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { generateOccurrences } from './recurring.service'
import { sendNtfy } from './notification.service'
import { assignedMessage } from './notification.formatters'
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

  if (enriched) void sendNtfy(enriched.assignedTo.ntfyTopic, assignedMessage(enriched))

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

  return (await choreInstance.list(where)).map(choreInstance.toDto)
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

function isRecordNotFoundError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: string }).code === 'P2025'
  )
}
