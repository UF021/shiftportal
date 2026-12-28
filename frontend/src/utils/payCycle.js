// Pay-cycle calculation for Ikan FM payroll staff.
//
// All arithmetic uses whole calendar dates in UTC so a clock change cannot
// shift a date by a day. The anchor is any known Friday pay day; every pay
// day is CYCLE_DAYS later (or earlier) on the same rhythm.

export const ANCHOR_PAY_DAY_ISO = '2027-01-01' // Friday
export const CYCLE_DAYS         = 28
export const IKAN_ORG_SLUG      = 'ikan-fm'

// ── Low-level date helpers (ISO YYYY-MM-DD <-> UTC math) ──────────────────────

function _parse(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function _format(utcMs) {
  const d = new Date(utcMs)
  const y  = d.getUTCFullYear()
  const m  = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

export function addDays(iso, delta) {
  return _format(_parse(iso) + delta * 86400000)
}

export function daysBetween(fromIso, toIso) {
  return Math.round((_parse(toIso) - _parse(fromIso)) / 86400000)
}

// ── UK "today" ────────────────────────────────────────────────────────────────

// Return the UK (Europe/London) calendar date for `now` as 'YYYY-MM-DD'.
// Uses Intl so clock changes and device timezone cannot shift the date.
export function ukCalendarDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const y = parts.find(p => p.type === 'year').value
  const m = parts.find(p => p.type === 'month').value
  const d = parts.find(p => p.type === 'day').value
  return `${y}-${m}-${d}`
}

// ── Core: next pay day + covered period ───────────────────────────────────────

export function nextPayDay(
  todayIso = ukCalendarDate(),
  anchorIso = ANCHOR_PAY_DAY_ISO,
  cycleDays = CYCLE_DAYS,
) {
  const diff = daysBetween(anchorIso, todayIso)
  const n    = Math.ceil(diff / cycleDays)
  const payDayIso    = addDays(anchorIso, n * cycleDays)
  const hoursFromIso = addDays(payDayIso, -35)
  const hoursToIso   = addDays(payDayIso, -8)
  return { payDayIso, hoursFromIso, hoursToIso }
}

// ── Display formatting ────────────────────────────────────────────────────────

// Return "Friday 01/01/2027" from '2027-01-01'. Weekday is always computed in
// UTC so it never drifts — the ISO date represents a calendar date, not a
// moment in a local timezone.
export function formatUkDate(iso) {
  const utcMs = _parse(iso)
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(utcMs))
  const [y, m, d] = iso.split('-')
  return `${weekday} ${d}/${m}/${y}`
}

// ── Visibility rule ───────────────────────────────────────────────────────────

// Decide whether the "Next pay day" card should render for a given user.
// Payroll staff of Ikan FM only. Subcontractors, blank types, and other
// companies all return false.
export function shouldShowPayDayCard(user) {
  if (!user) return false
  if (user.org_slug !== IKAN_ORG_SLUG) return false
  const t = (user.staff_type || '').toLowerCase().trim()
  return t === 'payroll'
}
