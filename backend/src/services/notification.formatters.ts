/** What a push says; `sendNtfy` turns it into an ntfy request. `click` is an app path. */
export interface NtfyMessage {
  title: string
  body: string
  priority?: 1 | 2 | 3 | 4 | 5
  tags?: string[]
  click?: string
}

interface AssignmentInfo {
  id: number
  template: { title: string; points: number }
  dueDate: Date
}

export function assignedMessage(a: AssignmentInfo): NtfyMessage {
  return {
    title: 'Chore-Ganizer',
    body: `${a.template.title} — due ${a.dueDate.toISOString().slice(0, 10)}`,
    priority: 3,
    tags: ['clipboard', 'bell'],
    click: `/chores/${a.id}`,
  }
}

export function dueSoonMessage(a: AssignmentInfo): NtfyMessage {
  return {
    title: 'Chore-Ganizer',
    body: `${a.template.title} — ${a.template.points} pts, due today`,
    priority: 4,
    tags: ['warning', 'alarm_clock'],
    click: `/chores/${a.id}`,
  }
}

export function badgeEarnedMessage(badge: { name: string; description: string; emoji: string }): NtfyMessage {
  return {
    title: 'Chore-Ganizer',
    body: `${badge.emoji} Badge earned: ${badge.name} — ${badge.description}`,
    priority: 3,
    tags: ['trophy'],
    click: '/profile',
  }
}

export function completedMessage(a: AssignmentInfo): NtfyMessage {
  return {
    title: 'Chore-Ganizer',
    body: `${a.template.title} — +${a.template.points} points earned`,
    priority: 2,
    tags: ['white_check_mark', 'star'],
    click: `/chores/${a.id}`,
  }
}

export function overdueMessage(a: AssignmentInfo, now = new Date()): NtfyMessage {
  const due = new Date(a.dueDate.toISOString().slice(0, 10))
  const today = new Date(now.toISOString().slice(0, 10))
  const days = Math.round((today.getTime() - due.getTime()) / 86400000)
  const label = days <= 1 ? 'overdue' : `overdue ${days} days`
  return {
    title: 'Chore-Ganizer',
    body: `${a.template.title} — ${label}`,
    priority: 5,
    tags: ['warning', 'exclamation'],
    click: `/chores/${a.id}`,
  }
}

export function nudgeMessage(a: AssignmentInfo, parentName: string): NtfyMessage {
  return {
    title: 'Chore-Ganizer',
    body: `Gentle reminder 👀 "${a.template.title}" is waiting · from ${parentName}`,
    priority: 3,
    tags: ['bell', 'eyes'],
    click: `/chores/${a.id}`,
  }
}

export function testMessage(): NtfyMessage {
  return {
    title: 'Test notification',
    body: 'If you can see this, notifications are working.',
    priority: 3,
    tags: ['white_check_mark'],
  }
}
