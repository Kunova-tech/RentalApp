import assert from 'node:assert/strict'
import test from 'node:test'
import { agreedProcesses, malaysiaDate, todayProcesses, unassignedProcesses, processAgreementDrafts, returnAgreementDrafts } from '../../src/utils/processAgreements.js'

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
    { ...process, id: 'returned-today', returnedAt: '2026-11-24T01:00:00Z' },
    { ...process, id: 'yesterday', createdAt: '2026-11-23T15:59:59Z' },
    { ...process, id: 'late-today', createdAt: '2026-11-24T15:59:59Z' },
    { ...process, id: 'tomorrow', createdAt: '2026-11-24T16:00:00Z' },
    { ...process, id: 'missing', createdAt: null },
  ], now).map((row) => row.id), ['p1', 'late-today'])
})

test('unassigned processes include older records and exclude saved agreements and returned records', () => {
  const rows = [process,
    { ...process, id: 'older', createdAt: '2025-01-01T00:00:00Z' },
    { ...process, id: 'assigned' },
    { ...process, id: 'returned', returnedAt: '2026-11-24T01:00:00Z' },
  ]
  assert.deepEqual(unassignedProcesses(rows, [
    { processId: 'assigned', id: 'agreement-1', kind: 'rental' },
    { processId: 'assigned', id: 'agreement-2', kind: 'return' },
  ]).map((row) => row.id), ['p1', 'older'])
  assert.deepEqual(unassignedProcesses(rows, []).map((row) => row.id), ['p1', 'older', 'assigned'])
})

test('return agreement selection includes unconfirmed rentals and excludes existing return agreements', () => {
  const returned = { ...process, id: 'returned', returnedAt: '2026-11-25T01:00:00Z' }
  const rows = [process, returned,
    { ...returned, id: 'documented' },
    { ...process, id: 'unassigned', returnedAt: returned.returnedAt },
    { ...process, id: 'return-only', returnedAt: returned.returnedAt }]
  const links = [
    { processId: process.id, kind: 'rental', id: 'rental-1' },
    { processId: process.id, kind: 'rental', id: 'rental-2' },
    { processId: returned.id, kind: 'rental', id: 'rental-1' },
    { processId: 'documented', kind: 'rental', id: 'rental-3' },
    { processId: 'documented', kind: 'return', id: 'return-1' },
    { processId: 'return-only', kind: 'return', id: 'return-2' },
  ]
  assert.deepEqual(agreedProcesses(rows, links).map((row) => row.id), [process.id, 'returned'])
  assert.deepEqual(agreedProcesses(rows, []), [])
  assert.deepEqual(processAgreementDrafts(agreedProcesses(rows, links))[0].items.map((item) => item.process.id), [process.id, 'returned'])
})

test('agreement mapping uses real machines, full customer details, manual totals and no demo values', () => {
  const customers = [{ id: 'c1', name: 'Personal', company: 'Real company', companyNo: 'SSM-1',
    companyLocation: 'Real address', rep: 'Real PIC', repPhone: '0123456789' }]
  const [draft] = processAgreementDrafts([process, { ...process, id: 'p2', price: null }], customers)
  assert.equal(draft.values.customer, 'Real company')
  assert.equal(draft.values.hirerRegNo, 'SSM-1')
  assert.equal(draft.values.address, 'Real address')
  assert.equal(draft.values.pic, '')
  assert.equal(draft.values.telNo, '')
  assert.equal(draft.values.hireTo, '')
  assert.equal(draft.values.no, '')
  assert.equal(draft.values.deposit, undefined)
  assert.equal(draft.items[0].rate, '0')
  assert.equal(draft.items[1].rate, '')
  assert.equal(draft.items[0].per, 'rental')
  assert.deepEqual(draft.items[0].process, process)
  assert.deepEqual(draft.machines[0], machine)
})

test('same customer machines share one agreement, with mixed period headers left blank', () => {
  const drafts = processAgreementDrafts([
    process, { ...process, id: 'same', machine: { ...machine, unitNo: 'UNIT-2', model: 'Other model' } },
    { ...process, id: 'other-period', endDate: '2026-12-01' },
  ])
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0].items.length, 3)
  assert.equal(drafts[0].items[0].unit, 'UNIT-1')
  assert.equal(drafts[0].items[1].unit, 'UNIT-2')
  assert.equal(drafts[0].machines[1].model, 'Other model')
  assert.equal(drafts[0].values.customer, 'Historical name')
  assert.equal(drafts[0].values.hireTo, '')
  assert.equal(drafts[0].values.pic, '')
  assert.equal(drafts[0].values.telNo, '')
  assert.equal(processAgreementDrafts([process])[0].values.customer, 'Historical name')
  assert.deepEqual(processAgreementDrafts([]), [])
})

test('return drafts inherit saved rental values and selected items without changing the rental', () => {
  const snapshot = {
    values: { no: '00001', date: '2026-11-20', pic: 'Saved PIC', telNo: '0123456789', remarks: 'Saved remarks', hireFrom: '2026-11-01', hireTo: '2026-12-01' },
    items: [{ id: 'old-item', unit: 'UNIT-1', title: 'Saved description', rate: '250', qty: '2', per: 'month', process: { ...process, price: 516.13 } },
      { id: 'other', unit: 'UNIT-2', process: { ...process, id: 'other' } }],
    machines: [{ ...machine, model: 'Saved model' }],
  }
  const before = structuredClone(snapshot)
  const rental = { kind: 'rental', snapshot }
  const [draft] = returnAgreementDrafts([process], [rental], new Date('2026-11-26T01:00:00Z'))
  assert.equal(draft.values.pic, 'Saved PIC')
  assert.equal(draft.values.telNo, '0123456789')
  assert.equal(draft.values.remarks, 'Saved remarks')
  assert.equal(draft.values.hireFrom, '')
  assert.equal(draft.values.hireTo, '')
  assert.equal(draft.values.no, '')
  assert.equal(draft.values.date, '2026-11-26')
  assert.equal(draft.items.length, 1)
  assert.equal(draft.items[0].rate, '250')
  assert.equal(draft.items[0].per, 'month')
  assert.equal(draft.items[0].rentalAmount, 516.13)
  assert.equal(draft.items[0].title, 'Saved description')
  assert.equal(draft.machines[0].model, 'Saved model')
  draft.items[0].rate = '100'
  draft.machines[0].model = 'Changed'
  assert.deepEqual(snapshot, before)
  assert.throws(() => returnAgreementDrafts([process], []), /could not be loaded/)
  const second = { ...process, id: 'second' }
  const [combined] = returnAgreementDrafts([process, second], [rental, { kind: 'rental', snapshot: {
    ...snapshot, values: { ...snapshot.values, remarks: 'Different' },
    items: [{ ...snapshot.items[0], process: second }],
  } }])
  assert.equal(combined.items.length, 2)
  assert.equal(combined.values.pic, 'Saved PIC')
  assert.equal(combined.values.remarks, '')
})

test('agreements reject different company accounts even with matching names', () => {
  assert.throws(() => processAgreementDrafts([process, { ...process, id: 'p2', customerId: 'c2' }]), /same company/)
  assert.throws(() => processAgreementDrafts([process, { ...process, id: 'p2', customerId: null }]), /same company/)
  assert.throws(() => processAgreementDrafts([
    { ...process, customerId: null }, { ...process, id: 'p2', customerId: null },
  ]), /same company/)
  assert.equal(processAgreementDrafts([{ ...process, customerId: null, customer: null }]).length, 1)
})
