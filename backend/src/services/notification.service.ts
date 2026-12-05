import { prisma } from '../config/prisma'
import { AppError } from '../middleware/errorHandler'
import { isNtfyConfigured, getNtfyConfig, getOverdueConfig } from '../config/notifications'
import { completedMessage, testMessage, type NtfyMessage } from './notification.formatters'

export { isNtfyConfigured, getOverdueConfig }

function absoluteClickUrl(path: string): string | null {
  const frontendUrl = (process.env.FRONTEND_URL ?? '').trim()
  if (!frontendUrl) return null
  return `${frontendUrl.replace(/\/+$/, '')}${path}`
}

/**
 * POST one message to an ntfy topic. Never throws: returns false when ntfy is
 * unconfigured, the topic is null, or delivery fails (ADR-001).
 */
export async function sendNtfy(topic: string | null, message: NtfyMessage): Promise<boolean> {
  if (!isNtfyConfigured || !topic) return false
  const { baseUrl } = getNtfyConfig()
  const url = `${baseUrl}/${encodeURIComponent(topic)}`
  const headers: Record<string, string> = {
    Title: message.title,
    Priority: String(message.priority ?? 3),
  }
  if (message.tags?.length) headers['Tags'] = message.tags.join(',')
  if (message.click) {
    const clickUrl = absoluteClickUrl(message.click)
    if (clickUrl) headers['Click'] = clickUrl
  }
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 3000)
  try {
    const response = await fetch(url, { method: 'POST', body: message.body, headers, signal: controller.signal })
    if (!response.ok) {
      console.warn(`[ntfy] send failed for topic ${topic}: server responded ${response.status} ${response.statusText}`)
      return false
    }
    return true
  } catch (err) {
    console.warn(`[ntfy] send failed for topic ${topic}: ${err instanceof Error ? err.message : String(err)}`)
    return false
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function sendTestNotification(userId: number): Promise<boolean> {
  if (!isNtfyConfigured) {
    throw new AppError('Notifications are not configured on this server (NTFY_BASE_URL not set)', 400)
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { ntfyTopic: true } })
  if (!user?.ntfyTopic) {
    throw new AppError('No ntfy topic is set for this user', 400)
  }
  return sendNtfy(user.ntfyTopic, testMessage())
}

export async function notifyParentsOfChoreCompletion(assignment: {
  id: number
  template: { title: string; points: number }
  dueDate: Date
}): Promise<void> {
  try {
    const parents = await prisma.user.findMany({
      where: { role: 'PARENT' },
      select: { ntfyTopic: true },
    })
    const message = completedMessage(assignment)
    for (const parent of parents) void sendNtfy(parent.ntfyTopic, message)
  } catch (err) {
    console.warn(
      `[ntfy] failed to look up parents for completion notification: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}
