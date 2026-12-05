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

  it('crosses the UTC date when local time is already the next day', () => {
    expect(startOfLocalDay(new Date('2026-08-02T23:10:00Z'), 'Europe/Oslo').toISOString()).toBe(
      '2026-08-02T22:00:00.000Z'
    )
  })
})
