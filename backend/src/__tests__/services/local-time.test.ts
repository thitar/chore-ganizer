import { localDateStr, localTime, startOfLocalDay } from '../../services/local-time'

describe('localDateStr', () => {
  it('formats a UTC date into a date string in the given timezone', () => {
    expect(localDateStr(new Date('2026-08-02T00:00:00Z'), 'Europe/Oslo')).toBe('2026-08-02')
    expect(localDateStr(new Date('2026-08-02T22:00:00Z'), 'Europe/Oslo')).toBe('2026-08-03')
  })
})

describe('localTime', () => {
  it('returns the wall-clock hour and minute in the given timezone', () => {
    // Oslo is UTC+2 in summer
    expect(localTime(new Date('2026-08-02T06:30:00Z'), 'Europe/Oslo')).toEqual({ hour: 8, minute: 30 })
  })

  it('uses a 0-23 hour cycle at local midnight', () => {
    expect(localTime(new Date('2026-08-02T22:05:00Z'), 'Europe/Oslo')).toEqual({ hour: 0, minute: 5 })
  })
})

describe('startOfLocalDay', () => {
  it('returns the instant of local midnight for the day containing `now`', () => {
    expect(startOfLocalDay(new Date('2026-08-02T06:30:15.250Z'), 'Europe/Oslo').toISOString()).toBe(
      '2026-08-01T22:00:00.000Z'
    )
  })

  it('uses the offset in effect at midnight on a spring-forward day', () => {
    // Oslo 2026-03-29: CET (+1) until 01:00Z, then CEST (+2). Midnight was 23:00Z.
    expect(startOfLocalDay(new Date('2026-03-29T10:00:00Z'), 'Europe/Oslo').toISOString()).toBe(
      '2026-03-28T23:00:00.000Z'
    )
  })

  it('uses the offset in effect at midnight on a fall-back day', () => {
    // Oslo 2026-10-25: CEST (+2) until 01:00Z, then CET (+1). Midnight was 22:00Z.
    expect(startOfLocalDay(new Date('2026-10-25T10:00:00Z'), 'Europe/Oslo').toISOString()).toBe(
      '2026-10-24T22:00:00.000Z'
    )
  })

  it('works in timezones west of UTC', () => {
    expect(startOfLocalDay(new Date('2026-08-02T03:00:00Z'), 'America/New_York').toISOString()).toBe(
      '2026-08-01T04:00:00.000Z'
    )
  })

  it('crosses the UTC date when local time is already the next day', () => {
    expect(startOfLocalDay(new Date('2026-08-02T23:10:00Z'), 'Europe/Oslo').toISOString()).toBe(
      '2026-08-02T22:00:00.000Z'
    )
  })
})
