import { sendNtfy, isNtfyConfigured, getOverdueConfig } from './notification.service'
import { dueSoonMessage } from './notification.formatters'
import { generateOccurrences } from './recurring.service'
import * as choreInstance from './chore-instance'
import { localDateStr, localTime } from './local-time'

// Sends the "due today" push for each open chore due today in NOTIFY_TIMEZONE.
// Runs from the server's 5-minute sweep. Chores have a due date but no time,
// so it waits for the same send time as the overdue sweep (NOTIFY_OVERDUE_HOUR)
// rather than firing just after local midnight.
export async function notifyDueSoon(now = new Date()): Promise<void> {
  if (!isNtfyConfigured) return

  const { timezone, hour, minute } = getOverdueConfig()
  const { hour: curHour, minute: curMinute } = localTime(now, timezone)
  const isPastSendTime = curHour > hour || (curHour === hour && curMinute >= minute)
  if (!isPastSendTime) return

  // Due dates are stored as UTC midnight of their calendar day.
  const today = new Date(`${localDateStr(now, timezone)}T00:00:00Z`)
  const tomorrow = new Date(today)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)

  // Recurring occurrences are created lazily; make sure today's exist even if
  // nobody has opened the app yet.
  await generateOccurrences(today, today)

  const dueToday = await choreInstance.list({
    status: { in: ['PENDING', 'PARTIALLY_COMPLETE'] },
    dueNotifiedAt: null,
    dueDate: { gte: today, lt: tomorrow },
  })

  for (const item of dueToday) {
    const topic = item.assignedTo?.ntfyTopic
    if (!topic) continue

    // Claim before sending: only the sweep that wins the claim sends, so
    // overlapping sweeps can't double-notify.
    if (!(await choreInstance.markDueNotified({ id: item.id, type: item.type }, now))) continue

    void sendNtfy(topic, dueSoonMessage({ id: item.id, template: item.template, dueDate: item.dueDate }))
  }
}
