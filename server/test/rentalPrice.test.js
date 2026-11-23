import assert from 'node:assert/strict'
import test from 'node:test'
import { rentalPrice } from '../../src/utils/processes.js'

test('rent uses actual month lengths including leap years and counts both dates', () => {
  assert.equal(rentalPrice(3100, '2026-01-01', '2026-01-31'), '3100.00')
  assert.equal(rentalPrice(3100, '2026-01-10', '2026-01-10'), '100.00')
  assert.equal(rentalPrice(2800, '2026-02-01', '2026-02-28'), '2800.00')
  assert.equal(rentalPrice(2800, '2026-02-01', '2026-02-07'), '700.00')
  assert.equal(rentalPrice(2900, '2028-02-29', '2028-02-29'), '100.00')
  assert.equal(rentalPrice(3000, '2026-04-01', '2026-04-30'), '3000.00')
})

test('cross-month rent adds each month at its own rate and rounds the final sum', () => {
  assert.equal(rentalPrice(3100, '2026-01-31', '2026-02-01'), '210.71')
  assert.equal(rentalPrice('3100.00', '2026-01-01', '2026-02-28'), '6200.00')
  assert.equal(rentalPrice(3100, '2026-12-31', '2027-01-01'), '200.00')
  assert.equal(rentalPrice(100, '2026-01-01', '2026-01-03'), '9.68')
  assert.equal(rentalPrice(0, '2026-01-01', '2026-01-03'), '0.00')
})

test('missing rates and incomplete or invalid dates do not produce an automatic price', () => {
  for (const rate of [undefined, null, '', -1, Infinity, 'abc']) {
    assert.equal(rentalPrice(rate, '2026-01-01', '2026-01-03'), null)
  }
  for (const [start, end] of [['', '2026-01-01'], ['2026-02-29', '2026-03-01'], ['2026-01-02', '2026-01-01']]) {
    assert.equal(rentalPrice(100, start, end), null)
  }
})

test('complete rental months cost the monthly rate regardless of calendar boundaries', () => {
  assert.equal(rentalPrice(200, '2026-11-20', '2026-12-19'), '200.00')
  assert.equal(rentalPrice(200, '2026-11-20', '2027-01-19'), '400.00')
  assert.equal(rentalPrice(200, '2026-02-20', '2026-03-19'), '200.00')
  assert.equal(rentalPrice(200, '2028-02-20', '2028-03-19'), '200.00')
  assert.equal(rentalPrice(200, '2026-11-20', '2026-12-20'), '206.45')
  assert.equal(rentalPrice(200, '2026-11-20', '2026-12-18'), '189.46')
})

test('month-end anniversaries clamp short months and retain the original day afterwards', () => {
  assert.equal(rentalPrice(200, '2026-01-31', '2026-02-27'), '200.00')
  assert.equal(rentalPrice(200, '2028-01-31', '2028-02-28'), '200.00')
  assert.equal(rentalPrice(200, '2026-01-31', '2026-03-30'), '400.00')
})
