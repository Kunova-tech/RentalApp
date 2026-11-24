import assert from 'node:assert/strict'
import test from 'node:test'
import { malaysiaDate, todayProcesses, processAgreementDrafts } from '../../src/utils/processAgreements.js'

const machine = { unitNo: 'UNIT-1', tesNo: 'TES-1', brand: 'Custom', model: 'Actual model', serialNo: 'SN-1', frpValue: 5000 }
const process = { id: 'p1', machine, customerId: 'c1', customer: { name: 'Historical name' }, price: 0,
  rentalDate: '2026-11-25', endDate: null, rentalTime: '09:30', returnTime: '', createdAt: '2026-11-23T16:00:00Z' }

test('today uses creation time in Malaysia, including midnight boundaries, regardless of rental dates', () => {
  const now = new Date('2026-11-24T02:00:00Z')
  assert.equal(malaysiaDate(now), '2026-11-24')
  assert.equal(malaysiaDate(null), '')
  assert.equal(malaysiaDate('invalid'), '')
  assert.deepEqual(todayProcesses([
    process,
    { ...process, id: 'yesterday', createdAt: '2026-11-23T15:59:59Z' },
    { ...process, id: 'late-today', createdAt: '2026-11-24T15:59:59Z' },
    { ...process, id: 'tomorrow', createdAt: '2026-11-24T16:00:00Z' },
    { ...process, id: 'missing', createdAt: null },
  ], now).map((row) => row.id), ['p1', 'late-today'])
})

test('agreement mapping uses real machines, full customer details, manual totals and no demo values', () => {
  const customers = [{ id: 'c1', name: 'Personal', company: 'Real company', companyNo: 'SSM-1',
    companyLocation: 'Real address', rep: 'Real PIC', repPhone: '0123456789' }]
  const [draft] = processAgreementDrafts([process, { ...process, id: 'p2', price: null }], customers)
  assert.equal(draft.values.customer, 'Real company')
  assert.equal(draft.values.hirerRegNo, 'SSM-1')
  assert.equal(draft.values.address, 'Real address')
  assert.equal(draft.values.pic, 'Real PIC')
  assert.equal(draft.values.telNo, '0123456789')
  assert.equal(draft.values.hireTo, '')
  assert.equal(draft.values.no, '')
  assert.equal(draft.values.deposit, undefined)
  assert.equal(draft.items[0].rate, '0')
  assert.equal(draft.items[1].rate, '')
  assert.equal(draft.items[0].per, 'rental')
  assert.deepEqual(draft.items[0].process, process)
  assert.deepEqual(draft.machines[0], machine)
})

test('different hirers, periods and unassigned customers never share an agreement', () => {
  const drafts = processAgreementDrafts([
    process, { ...process, id: 'same' }, { ...process, id: 'other-customer', customerId: 'c2' },
    { ...process, id: 'other-period', endDate: '2026-12-01' },
    { ...process, id: 'unassigned1', customerId: null, customer: null },
    { ...process, id: 'unassigned2', customerId: null, customer: null },
  ])
  assert.deepEqual(drafts.map((draft) => draft.items.length), [2, 1, 1, 1, 1])
  assert.equal(drafts[0].values.customer, 'Historical name')
  assert.equal(drafts[3].values.customer, '')
  assert.deepEqual(processAgreementDrafts([]), [])
})
