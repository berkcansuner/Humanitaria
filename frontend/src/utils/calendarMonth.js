// Calendar-day arithmetic on YYYY-MM-DD strings, for the date field's calendar.
// Days are counted in UTC so a daylight-saving change never skips or repeats one.

function parts(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d }
}

function fromUtc(date) {
  return date.toISOString().slice(0, 10)
}

export function addDays(iso, n) {
  const { y, m, d } = parts(iso)
  return fromUtc(new Date(Date.UTC(y, m - 1, d + n)))
}

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

// The same day of the month `n` months on; the 31st lands on a shorter month's
// last day.
export function addMonths(iso, n) {
  const { y, m, d } = parts(iso)
  const first = new Date(Date.UTC(y, m - 1 + n, 1))
  const year = first.getUTCFullYear()
  const month = first.getUTCMonth() + 1
  return fromUtc(new Date(Date.UTC(year, month - 1, Math.min(d, daysInMonth(year, month)))))
}

// Monday = 0 … Sunday = 6.
export function weekdayIndex(iso) {
  const { y, m, d } = parts(iso)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

export function clampDay(iso, min, max) {
  if (min && iso < min) return min
  if (max && iso > max) return max
  return iso
}

export function monthStart(iso) {
  return `${iso.slice(0, 7)}-01`
}

export function monthEnd(iso) {
  const { y, m } = parts(iso)
  return `${iso.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, '0')}`
}

// The month of `iso` as six weeks of seven cells, Monday first: a YYYY-MM-DD
// string for each of its days and null around them. Always six rows, so the
// calendar keeps its height from month to month.
export function monthGrid(iso) {
  const first = monthStart(iso)
  const { y, m } = parts(first)
  const lead = weekdayIndex(first)
  const count = daysInMonth(y, m)
  const cells = Array.from({ length: 42 }, (_, i) => {
    const day = i - lead + 1
    return day >= 1 && day <= count ? addDays(first, day - 1) : null
  })
  return Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
}
