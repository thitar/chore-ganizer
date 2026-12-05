// Wall-clock helpers for a configured IANA timezone (OVERDUE_TIMEZONE).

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

/** The instant of local midnight that starts the day containing `now`. */
export function startOfLocalDay(now: Date, timezone: string): Date {
  const { hour, minute } = localTime(now, timezone)
  return new Date(
    now.getTime() - ((hour * 60 + minute) * 60 + now.getUTCSeconds()) * 1000 - now.getUTCMilliseconds()
  )
}
