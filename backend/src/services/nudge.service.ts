import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { sendNtfy } from './notification.service'
import { nudgeBody } from './notification.formatters'
import * as choreInstance from './chore-instance'

const NUDGE_COOLDOWN_MS = 15 * 60 * 1000

export async function nudge({ id, type, parentId }: { id: number; type: choreInstance.ChoreType; parentId: number }) {
  const [row, parent] = await Promise.all([
    choreInstance.load({ id, type }),
    prisma.user.findUnique({ where: { id: parentId }, select: { name: true } }),
  ])

  if (!row || !row.template) throw new AppError('Chore not found', 404)
  if (row.status !== 'PENDING') throw new AppError('Only pending chores can be nudged', 409)
  if (!row.assignedTo.ntfyTopic) throw new AppError('This child has not enabled push notifications', 400)

  const elapsed = row.lastNudgedAt ? Date.now() - row.lastNudgedAt.getTime() : Infinity
  if (elapsed < NUDGE_COOLDOWN_MS) {
    const minutes = Math.ceil((NUDGE_COOLDOWN_MS - elapsed) / 60000)
    throw new AppError(`You already nudged this chore. Try again in ${minutes} min.`, 429)
  }

  const claimed = await choreInstance.claimNudge({ id, type }, new Date(Date.now() - NUDGE_COOLDOWN_MS))
  if (!claimed) {
    const current = await choreInstance.load({ id, type })
    if (!current || !current.template || current.status !== 'PENDING') {
      throw new AppError('Only pending chores can be nudged', 409)
    }
    throw new AppError('You already nudged this chore. Try again soon.', 429)
  }

  const { title, body, priority, tags, click } = nudgeBody(
    { id, template: row.template, dueDate: row.dueDate },
    parent?.name ?? 'your parent'
  )
  const sent = await sendNtfy(row.assignedTo.ntfyTopic, title, body, { priority, tags, click })
  if (!sent) {
    await choreInstance.releaseNudge({ id, type }, row.lastNudgedAt)
    throw new AppError('Failed to deliver the reminder. Please try again.', 502)
  }

  return { id, type }
}
