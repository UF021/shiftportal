// Automated tests for payCycle.js — run with `node --test`.
//
// Verifies the 7 pay-cycle cases plus the 23:30-UTC-is-already-24-UK
// midnight edge, plus the "who sees the card" visibility rule.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  nextPayDay, ukCalendarDate, shouldShowPayDayCard, formatUkDate,
} from './payCycle.js'

const CASES = [
  ['2026-12-28', '2027-01-01', '2026-11-27', '2026-12-24'],
  ['2027-01-01', '2027-01-01', '2026-11-27', '2026-12-24'],
  ['2027-01-02', '2027-01-29', '2026-12-25', '2027-01-21'],
  ['2027-03-26', '2027-03-26', '2027-02-19', '2027-03-18'],
  ['2027-03-27', '2027-04-23', '2027-03-19', '2027-04-15'],
  ['2027-10-30', '2027-11-05', '2027-10-01', '2027-10-28'],
  ['2028-01-01', '2028-01-28', '2027-12-24', '2028-01-20'],
]

for (const [today, expectedPay, expectedFrom, expectedTo] of CASES) {
  test(`today ${today} -> pay day ${expectedPay} (${expectedFrom} to ${expectedTo})`, () => {
    const r = nextPayDay(today)
    assert.equal(r.payDayIso,    expectedPay,  'pay day')
    assert.equal(r.hoursFromIso, expectedFrom, 'hours from')
    assert.equal(r.hoursToIso,   expectedTo,   'hours to')
  })
}

test('midnight UK: 23 Apr 2027 23:30 UTC is already 24 Apr in UK', () => {
  // BST starts last Sunday of March; 23 April is in BST (UTC+1).
  // 23:30 UTC on 23/04 is 00:30 BST on 24/04.
  const moment = new Date('2027-04-23T23:30:00Z')
  const todayUk = ukCalendarDate(moment)
  assert.equal(todayUk, '2027-04-24', 'UK calendar date at 23:30 UTC on 23 Apr is 24 Apr')
  const r = nextPayDay(todayUk)
  assert.equal(r.payDayIso,    '2027-05-21')
  assert.equal(r.hoursFromIso, '2027-04-16')
  assert.equal(r.hoursToIso,   '2027-05-13')
})

test('display format: full day name + dd/mm/yyyy, normal hyphens', () => {
  assert.equal(formatUkDate('2027-01-01'), 'Friday 01/01/2027')
  assert.equal(formatUkDate('2026-11-27'), 'Friday 27/11/2026')
  assert.equal(formatUkDate('2026-12-24'), 'Thursday 24/12/2026')
})

test('visibility: Ikan FM payroll staff sees the card', () => {
  assert.equal(shouldShowPayDayCard({ org_slug: 'ikan-fm', staff_type: 'payroll' }), true)
})

test('visibility: Ikan FM subcontractor does not see the card', () => {
  assert.equal(shouldShowPayDayCard({ org_slug: 'ikan-fm', staff_type: 'subcontract' }), false)
})

test('visibility: Ikan FM staff with blank type does not see the card', () => {
  assert.equal(shouldShowPayDayCard({ org_slug: 'ikan-fm', staff_type: '' }),   false)
  assert.equal(shouldShowPayDayCard({ org_slug: 'ikan-fm', staff_type: null }), false)
  assert.equal(shouldShowPayDayCard({ org_slug: 'ikan-fm' }),                   false)
})

test('visibility: another company\'s payroll staff does not see the card', () => {
  assert.equal(shouldShowPayDayCard({ org_slug: 'acme-security', staff_type: 'payroll' }), false)
})

test('visibility: no user does not see the card', () => {
  assert.equal(shouldShowPayDayCard(null),      false)
  assert.equal(shouldShowPayDayCard(undefined), false)
})

// Sanity: all computed pay days are actually Fridays
test('every pay day is a Friday', () => {
  for (const [today] of CASES) {
    const { payDayIso } = nextPayDay(today)
    const utc = Date.UTC(...payDayIso.split('-').map((v, i) => i === 1 ? Number(v) - 1 : Number(v)))
    const dow = new Date(utc).getUTCDay() // 5 = Friday
    assert.equal(dow, 5, `${payDayIso} should be Friday (got day ${dow}) from today=${today}`)
  }
})
