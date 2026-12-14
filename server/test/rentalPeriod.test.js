import assert from 'node:assert/strict'
import test from 'node:test'
import { formatRentalDays, rentalMonthEnd, rentalMonths, rentalPeriodCalendar, rentalPeriodUnits } from '../../src/utils/rentalPeriod.js'

test('agreement terms count both hire dates and stay blank without a valid date range', () => {
  assert.equal(formatRentalDays('2026-12-02', '2026-12-02'), '1 day')
  assert.equal(formatRentalDays('2026-12-02', '2027-01-01'), '31 days')
  assert.equal(formatRentalDays('2024-02-28', '2024-03-01'), '3 days')
  assert.equal(formatRentalDays('2026-12-02', ''), '')
  assert.equal(formatRentalDays('2026-12-02', '2026-12-01'), '')
  assert.equal(formatRentalDays('2026-02-30', '2026-03-01'), '')
})

test('monthly rentals use inclusive calendar periods across months and years', () => {
  assert.equal(rentalMonthEnd('2026-11-20', 1), '2026-12-19')
  assert.equal(rentalMonthEnd('2026-11-20', 2), '2027-01-19')
  assert.equal(rentalMonthEnd('2026-12-01', 1), '2026-12-31')
  assert.equal(rentalMonthEnd('2026-11-20', 12), '2027-11-19')
})

test('monthly charges count complete hire months and prorate remaining days by calendar month length', () => {
  assert.equal(rentalPeriodUnits('month', '2026-11-01', '2026-11-30'), 1)
  assert.equal(rentalPeriodUnits('month', '2026-11-01', '2026-11-29'), 29 / 30)
  assert.equal(rentalPeriodUnits('month', '2026-11-20', '2026-12-19'), 1)
  assert.equal(rentalPeriodUnits('month', '2026-11-01', '2026-12-15'), 1 + 15 / 31)
  assert.equal(rentalPeriodUnits('month', '2026-11-28', '2026-12-04'), 3 / 30 + 4 / 31)
  assert.equal(rentalPeriodUnits('month', '2024-02-01', '2024-02-28'), 28 / 29)
  assert.equal(rentalPeriodUnits('month', '2026-01-31', '2026-02-28'), 1)
  assert.equal(rentalPeriodUnits('day', '2026-11-01', '2026-11-07'), 7)
  assert.equal(rentalPeriodUnits('week', '2026-11-01', '2026-11-07'), 1)
  assert.equal(rentalPeriodUnits('rental', '2026-11-01', '2026-11-30'), 1)
  assert.equal(rentalPeriodUnits('month', '2026-11-01', ''), 1)
})

test('month ends clamp to valid days, including leap years', () => {
  assert.equal(rentalMonthEnd('2026-01-31', 1), '2026-02-28')
  assert.equal(rentalMonthEnd('2024-01-31', 1), '2024-02-29')
  assert.equal(rentalMonthEnd('2024-02-29', 12), '2025-02-28')
})

test('saved monthly periods are recognized and manual dates remain custom', () => {
  assert.equal(rentalMonths('2026-11-20', '2027-01-19'), 2)
  assert.equal(rentalMonths('2026-11-20', '2026-12-10'), '')
  assert.equal(rentalMonths('2026-11-20', ''), '')
  assert.equal(rentalMonthEnd('20/11/202', 1), '')
  assert.equal(rentalMonthEnd('2026-02-30', 1), '')
  assert.equal(rentalMonthEnd('2026-11-20', 0), '')
  assert.equal(rentalMonthEnd('9999-12-31', 1), '')
})

test('the shared rental calendar offers month shortcuts and keeps the end date on or after the start', () => {
  const changes = []
  const { start, end } = rentalPeriodCalendar({
    rentalDate: '2026-12-02', endDate: '2027-02-01', onChange: (dates) => changes.push(dates), t: (key) => key,
  })
  assert.equal(end.min, '2026-12-02')
  assert.deepEqual(start.period.shortcuts.options.map(({ value }) => value),
    ['', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  assert.equal(start.period.shortcuts.isDisabled('', 2), true)
  start.period.shortcuts.onSelect('2026-12-02', 3)
  start.period.shortcuts.onSelect('2026-12-02', '')
  start.onChange({ target: { value: '2026-12-10' } })
  end.onChange({ target: { value: '' } })
  start.period.onChange({ rentalDate: '2026-12-14', endDate: '2026-12-14' })
  start.period.onChange({ rentalDate: '2026-12-14', endDate: '2026-12-20' })
  assert.deepEqual(changes, [
    { rentalDate: '2026-12-02', endDate: '2027-03-01' },
    { rentalDate: '2026-12-02', endDate: '' },
    { rentalDate: '2026-12-10', endDate: '2027-02-09' },
    { rentalDate: '2026-12-02', endDate: '' },
    { rentalDate: '2026-12-14', endDate: '' },
    { rentalDate: '2026-12-14', endDate: '2026-12-20' },
  ])
})
