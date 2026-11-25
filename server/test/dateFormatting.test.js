import assert from 'node:assert/strict'
import test from 'node:test'
import { dateFromInput, dateInputValue, formatDate, formatDateTime } from '../../src/utils/dates.js'
import { processErrors } from '../../src/utils/processes.js'

test('all displayed dates have padded days and months, with date-only values preserving their calendar day', () => {
  assert.equal(formatDate('2026-01-05'), '05/01/2026')
  assert.equal(formatDate('2024-02-29'), '29/02/2024')
  assert.equal(formatDate(new Date(2026, 10, 25, 15, 30)), '25/11/2026')
  assert.match(formatDateTime(new Date(2026, 0, 5, 15, 30)), /^05\/01\/2026, /)
  assert.equal(formatDate(null), '')
  assert.equal(formatDate('invalid'), '')
  assert.equal(formatDateTime(null), '')
})

test('dd/mm/yyyy typing round-trips ISO values without changing API validation and date ordering', () => {
  assert.equal(dateInputValue('2026-11-25'), '25/11/2026')
  assert.equal(dateFromInput('25/11/2026'), '2026-11-25')
  assert.equal(dateFromInput(''), '')
  assert.equal(dateFromInput('25/11/202'), '25/11/202')
  assert.equal(dateInputValue('25/11/202'), '25/11/202')
  assert.equal(dateFromInput('abc'), null)
  const values = { rentalDate: dateFromInput('25/11/2026'), endDate: dateFromInput('05/12/2026'), machineId: 'machine' }
  assert.deepEqual(processErrors(values), {})
  assert.equal(processErrors({ ...values, endDate: dateFromInput('24/11/2026') }).endDate, 'process.error.dateOrder')
  assert.equal(processErrors({ ...values, endDate: dateFromInput('31/02/2026') }).endDate, 'process.error.endDate')
})
