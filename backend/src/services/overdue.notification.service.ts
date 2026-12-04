import { prisma } from '../config/prisma'
import { sendNtfy, isNtfyConfigured, getOverdueConfig } from './notification.service'
import { overdueBody } from './notification.formatters'
import * as choreInstance from './chore-instance'

export function localDateStr(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function localTime(date: Date, timezone: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0'
  return { hour: Number(get('hour')), minute: Number(get('minute')) }
}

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
    const { title, body, priority, tags, click } = overdueBody(
      { id: item.id, template: item.template, dueDate: item.dueDate },
      now
    )

    // Only the sweep that wins the claim sends, so overlapping sweeps can't double-notify.
    if (!(await choreInstance.markOverdueNotified({ id: item.id, type: item.type }, now))) continue

    if (item.assignedTo?.ntfyTopic) {
      void sendNtfy(item.assignedTo.ntfyTopic, title, body, { priority, tags, click })
    }
    for (const parent of parents) {
      if (parent.ntfyTopic) {
        void sendNtfy(parent.ntfyTopic, title, body, { priority, tags, click })
      }
    }
  }
}
