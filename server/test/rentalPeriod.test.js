import assert from 'node:assert/strict'
import test from 'node:test'
import { rentalMonthEnd, rentalMonths } from '../../src/utils/rentalPeriod.js'

test('monthly rentals use inclusive calendar periods across months and years', () => {
  assert.equal(rentalMonthEnd('2026-11-20', 1), '2026-12-19')
  assert.equal(rentalMonthEnd('2026-11-20', 2), '2027-01-19')
  assert.equal(rentalMonthEnd('2026-12-01', 1), '2026-12-31')
  assert.equal(rentalMonthEnd('2026-11-20', 12), '2027-11-19')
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
