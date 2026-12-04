import { describe, it, expect } from 'vitest'
import {
  addDays,
  addMonths,
  clampDay,
  monthEnd,
  monthGrid,
  monthStart,
  weekdayIndex,
} from './calendarMonth.js'

describe('calendar day arithmetic', () => {
  it('steps over month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-12-04', 7)).toBe('2026-12-11')
  })

  it('does not skip or repeat a day where the clocks change', () => {
    // Europe and the US change clocks on these nights.
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30')
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26')
  })

  it('keeps the day of the month across months, or the last day of a shorter one', () => {
    expect(addMonths('2026-12-04', -1)).toBe('2026-11-04')
    expect(addMonths('2026-12-04', 1)).toBe('2027-01-04')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
  })

  it('counts weekdays from Monday', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0) // a Monday
    expect(weekdayIndex('2026-12-04')).toBe(4) // a Friday
    expect(weekdayIndex('2026-12-06')).toBe(6) // a Sunday
  })

  it('pulls a day outside the bounds to the nearest one', () => {
    expect(clampDay('2026-12-10', '2025-12-04', '2026-12-04')).toBe('2026-12-04')
    expect(clampDay('2025-01-01', '2025-12-04', '2026-12-04')).toBe('2025-12-04')
    expect(clampDay('2026-06-01', '2025-12-04', '2026-12-04')).toBe('2026-06-01')
    expect(clampDay('2026-06-01', '', '')).toBe('2026-06-01')
  })

  it('knows the first and last day of a month', () => {
    expect(monthStart('2026-02-17')).toBe('2026-02-01')
    expect(monthEnd('2026-02-17')).toBe('2026-02-28')
    expect(monthEnd('2024-02-01')).toBe('2024-02-29')
    expect(monthEnd('2026-12-04')).toBe('2026-12-31')
  })
})

describe('monthGrid', () => {
  it('lays a month out in six weeks from Monday', () => {
    const weeks = monthGrid('2026-12-04') // 1 December 2026 is a Tuesday
    expect(weeks).toHaveLength(6)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
    expect(weeks[4].slice(0, 4)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
    expect(weeks[5].every((d) => d === null)).toBe(true)
  })

  it('holds every day of the month once', () => {
    for (const [month, days] of [
      ['2026-02-10', 28],
      ['2024-02-10', 29],
      ['2026-11-30', 30],
      ['2026-08-01', 31],
    ]) {
      const cells = monthGrid(month).flat().filter(Boolean)
      expect(cells).toHaveLength(days)
      expect(new Set(cells).size).toBe(days)
      expect(cells[0]).toBe(monthStart(month))
    }
  })

  it('starts on the first row when the month begins on a Sunday', () => {
    const weeks = monthGrid('2026-11-15') // 1 November 2026 is a Sunday
    expect(weeks[0]).toEqual([null, null, null, null, null, null, '2026-11-01'])
    expect(weeks[5][0]).toBe('2026-11-30')
  })
})
