import { AppError } from '../middleware/errorHandler'
import { getOverdueConfig } from './notification.service'
import { localTime } from './overdue.notification.service'
import * as choreInstance from './chore-instance'

function startOfTodayInTz(now: Date, timezone: string): Date {
  const { hour, minute } = localTime(now, timezone)
  return new Date(
    now.getTime() - ((hour * 60 + minute) * 60 + now.getUTCSeconds()) * 1000 - now.getUTCMilliseconds()
  )
}

export async function listOverdue(now = new Date()) {
  const before = startOfTodayInTz(now, getOverdueConfig().timezone)
  const items = await choreInstance.list({ status: 'PENDING', dueDate: { lt: before } })
  return items.map(choreInstance.toDto)
}

type CancelInput = { id: number; type: 'REGULAR' | 'RECURRING'; penalty?: number }

export async function cancel(data: CancelInput) {
  const penalty = data.penalty ?? 0
  if (!Number.isInteger(penalty) || penalty < 0) {
    throw new AppError('Penalty must be a non-negative integer', 400)
  }
  return choreInstance.toDto(await choreInstance.cancel({ id: data.id, type: data.type }, penalty))
}

export async function reschedule(data: { id: number; type: 'REGULAR' | 'RECURRING'; dueDate: string }) {
  return choreInstance.toDto(await choreInstance.reschedule({ id: data.id, type: data.type }, new Date(data.dueDate)))
}
