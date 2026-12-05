import { prisma } from '../config/prisma'
import { sendNtfy, isNtfyConfigured, getOverdueConfig } from './notification.service'
import { overdueMessage } from './notification.formatters'
import * as choreInstance from './chore-instance'
import { localDateStr, localTime } from './local-time'

export async function notifyOverdue(now = new Date()): Promise<void> {
  if (!isNtfyConfigured) return

  const { timezone, hour, minute } = getOverdueConfig()
  const todayStr = localDateStr(now, timezone)
  const { hour: curHour, minute: curMinute } = localTime(now, timezone)
  const isPastSendTime = curHour > hour || (curHour === hour && curMinute >= minute)
  if (!isPastSendTime) return

  const tomorrow = new Date(`${todayStr}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)

  const pending = await choreInstance.list({ status: 'PENDING', overdueNotifiedAt: null, dueDate: { lt: tomorrow } })
  const overdueItems = pending.filter(
    (item) => localDateStr(item.dueDate, timezone) < todayStr
  )
  if (overdueItems.length === 0) return

  const parents = await prisma.user.findMany({ where: { role: 'PARENT' }, select: { ntfyTopic: true } })

  for (const item of overdueItems) {
    const message = overdueMessage(
      { id: item.id, template: item.template, dueDate: item.dueDate },
      now
    )

    // Only the sweep that wins the claim sends, so overlapping sweeps can't double-notify.
    if (!(await choreInstance.markOverdueNotified({ id: item.id, type: item.type }, now))) continue

    if (item.assignedTo?.ntfyTopic) {
      void sendNtfy(item.assignedTo.ntfyTopic, message)
    }
    for (const parent of parents) {
      void sendNtfy(parent.ntfyTopic, message)
    }
  }
}
