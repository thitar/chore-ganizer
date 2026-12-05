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

/** Offset (ms) of `timezone` from UTC at `date`: local wall clock minus UTC. */
function utcOffsetMs(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0')
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return wall - Math.floor(date.getTime() / 1000) * 1000
}

/**
 * The instant of local midnight that starts the day containing `now`. Uses the
 * offset in effect at midnight, not at `now`, so DST-change days are right.
 */
export function startOfLocalDay(now: Date, timezone: string): Date {
  const midnightAsUtc = Date.parse(`${localDateStr(now, timezone)}T00:00:00Z`)
  // First guess uses the offset at `now`; re-reading the offset at that guess
  // corrects it when a DST change happened between midnight and `now`.
  const guess = midnightAsUtc - utcOffsetMs(now, timezone)
  return new Date(midnightAsUtc - utcOffsetMs(new Date(guess), timezone))
}
