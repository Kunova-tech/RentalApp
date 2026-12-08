import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { validateProcess } from '../src/validators/processValidator.js'
import { initializeProcessSchema } from '../src/database/processSchema.js'
import { createProcessRepository } from '../src/repositories/processRepository.js'
import { processJson } from '../src/models/processModel.js'
import { machineHasRentalConflict, processErrors, rentalDateFromInput, rentalDateInput, rentalPeriodsOverlap } from '../../src/utils/processes.js'

const input = { machineId: '1', rentalDate: '2026-11-19', endDate: '2026-11-20' }
const id = '00000000-0000-4000-8000-000000000001'
const customerId = '00000000-0000-4000-8000-000000000002'

test('YYYY-MM-DD input preserves hyphens and calendar validation through the API', () => {
  for (const [typed, iso] of [['2026-11-23', '2026-11-23'], ['2028-02-29', '2028-02-29']]) {
    assert.equal(rentalDateFromInput(typed), iso)
    assert.equal(rentalDateInput(iso), iso)
    assert.equal(validateProcess({ ...input, rentalDate: rentalDateFromInput(typed), endDate: '' }).rentalDate, iso)
  }
  for (const typed of ['2026-02-29', '2026-13-01', '0000-01-01', '2026-11']) {
    assert.equal(processErrors({ ...input, rentalDate: rentalDateFromInput(typed) }).rentalDate, 'process.error.rentalDate')
  }
  assert.equal(rentalDateFromInput(''), '')
  assert.equal(rentalDateFromInput('2026a123'), null)
  assert.equal(rentalDateFromInput('20261123'), null)
  assert.equal(rentalDateFromInput('23-11-2026'), null)
  for (const partial of ['2026', '2026-', '2026-1', '2026-11-', '2026-11-2']) {
    assert.equal(rentalDateFromInput(partial), partial)
  }
  assert.equal(rentalDateFromInput('202611234'), null)
  assert.equal(processErrors({ ...input, rentalDate: '2026-11-23', endDate: rentalDateFromInput('2026-11-22') }).endDate, 'process.error.dateOrder')
})

test('return confirmation sets the actual return date and timestamp and survives reads and repeated clicks', async () => {
  const { request } = fixture()
  assert.equal((await request(`/${id}`)).body.data.returnedAt, null)
  const returned = await request(`/${id}/return`, 'PATCH', { returnedAt: 'forged' })
  assert.equal(returned.status, 200)
  assert.equal(returned.body.data.returnedAt, '2026-11-23T09:00:00.000Z')
  assert.equal(returned.body.data.endDate, '2026-11-23')
  const repeated = await request(`/${id}/return`, 'PATCH')
  assert.equal(repeated.body.data.returnedAt, returned.body.data.returnedAt)
  assert.equal(repeated.body.data.endDate, returned.body.data.endDate)
  assert.equal((await request()).body.data[0].returnedAt, returned.body.data.returnedAt)
  assert.equal((await request(`/${id}`, 'PUT', input)).body.data.returnedAt, returned.body.data.returnedAt)
  assert.equal(machineHasRentalConflict('1', input, [returned.body.data]), false)
})

test('return confirmation rejects missing, disabled, future rentals and invalid requests', async () => {
  assert.equal((await fixture({ missingProcess: true }).request(`/${id}/return`, 'PATCH')).status, 404)
  assert.equal((await fixture({ futureRental: true }).request(`/${id}/return`, 'PATCH')).status, 409)
  const { request } = fixture()
  await request(`/${id}/status`, 'PATCH', { status: 'disable' })
  assert.equal((await request(`/${id}/return`, 'PATCH')).status, 409)
  assert.equal((await request(`/${id}/return`)).status, 405)
  assert.equal((await request('/invalid/return', 'PATCH')).status, 400)
  assert.equal((await request(`/${id}`)).body.data.returnedAt, null)
})

test('return confirmation requires a saved rental agreement and ignores forged client approval', async () => {
  const { request } = fixture({ hasRentalAgreement: false })
  const before = (await request(`/${id}`)).body.data
  const rejected = await request(`/${id}/return`, 'PATCH', { hasRentalAgreement: true })
  assert.equal(rejected.status, 409)
  assert.match(rejected.body.error, /saved rental agreement/)
  assert.deepEqual((await request(`/${id}`)).body.data, before)
})

test('return confirmation migration defaults old records to unreturned and is a no-op on restart', async () => {
  const columns = ['updated_at', 'status', 'end_date', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id']
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); columns.push('returned_at') }
    return [[]]
  } }
  await initializeProcessSchema(db)
  await initializeProcessSchema(db)
  assert.deepEqual(alterations, ['ALTER TABLE processes ADD COLUMN returned_at TIMESTAMP(3) NULL DEFAULT NULL'])
})

test('return date is optional on create and can be cleared on edit', async () => {
  for (const endDate of [undefined, null, '']) {
    assert.equal(validateProcess({ ...input, endDate }).endDate, null)
    for (const [path, method] of [['', 'POST'], [`/${id}`, 'PUT']]) {
      const { request } = fixture({ endDate: null })
      const result = await request(path, method, { ...input, endDate })
      assert.equal(result.status, method === 'POST' ? 201 : 200)
      assert.equal(result.body.data.endDate, null)
    }
  }
})

test('open-ended rentals reserve all dates from their start', () => {
  const open = { rentalDate: '2026-11-19', endDate: null }
  assert.equal(rentalPeriodsOverlap(open, { rentalDate: '2027-01-01', endDate: '2027-01-02' }), true)
  assert.equal(rentalPeriodsOverlap({ rentalDate: '2027-01-01', endDate: '' }, open), true)
  assert.equal(rentalPeriodsOverlap(open, { rentalDate: '2026-11-17', endDate: '2026-11-18' }), false)
})

test('return date migration allows NULL once and preserves existing rows', async () => {
  for (const field of ['end_date', 'return_date']) {
    const columns = ['updated_at', 'status', 'returned_at', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id'].map((Field) => ({ Field, Null: 'YES' }))
    const dateColumn = { Field: field, Null: 'NO' }
    columns.push(dateColumn)
    const alterations = []
    const db = { async execute(sql) {
      if (sql.startsWith('SHOW COLUMNS')) return [columns]
      if (sql.startsWith('ALTER TABLE')) {
        alterations.push(sql)
        if (sql.includes('RENAME COLUMN')) dateColumn.Field = 'end_date'
        if (sql.includes('MODIFY COLUMN')) dateColumn.Null = 'YES'
      }
      return [[]]
    } }
    await initializeProcessSchema(db)
    await initializeProcessSchema(db)
    assert.deepEqual(alterations, [
      ...(field === 'return_date' ? ['ALTER TABLE processes RENAME COLUMN return_date TO end_date'] : []),
      'ALTER TABLE processes MODIFY COLUMN end_date DATE NULL',
    ])
  }
})

test('unreturned rentals block all dates, exclude the edited process and ignore disabled rentals', () => {
  const existing = { id, machineId: '1', status: 'enable', rentalDate: '2026-11-19', endDate: '2026-11-20', rentalTime: '09:00', returnTime: '10:00' }
  const selected = { rentalDate: '2026-11-20', endDate: '2026-11-20', rentalTime: '09:30', returnTime: '11:00' }
  assert.equal(machineHasRentalConflict('1', selected, [existing]), true)
  assert.equal(machineHasRentalConflict('2', selected, [existing]), false)
  assert.equal(machineHasRentalConflict('1', selected, [existing], id), false)
  assert.equal(machineHasRentalConflict('1', selected, [{ ...existing, status: 'disable' }]), false)
  assert.equal(machineHasRentalConflict('1', { rentalDate: '2027-01-01', endDate: '2027-01-02' }, [existing]), true)
  assert.equal(machineHasRentalConflict('1', { rentalDate: '2026-01-01', endDate: '2026-01-02' }, [existing]), true)
  assert.equal(rentalPeriodsOverlap({ ...selected, rentalTime: '10:00' }, existing), true)
  assert.equal(rentalPeriodsOverlap({ ...selected, rentalTime: '10:01' }, existing), true)
  assert.equal(rentalPeriodsOverlap({ rentalDate: '2026-11-21', endDate: '2026-11-22' }, existing), false)
  assert.equal(rentalPeriodsOverlap({ rentalDate: '2026-11-18', endDate: '2026-11-18' }, existing), false)
  assert.equal(rentalPeriodsOverlap({ rentalDate: '', endDate: '' }, existing), false)
  assert.equal(machineHasRentalConflict('1', { rentalDate: selected.rentalDate, endDate: selected.endDate }, [existing]), true)
  assert.equal(rentalPeriodsOverlap(selected, { ...existing, rentalTime: null, returnTime: null }), true)
  assert.equal(rentalPeriodsOverlap({ ...selected, rentalDate: '2026-11-18', endDate: '2026-11-21' }, existing), true)
})

test('overlapping create and edit requests return a field conflict and roll back before saving', async () => {
  const bookings = [{ rentalDate: input.rentalDate, endDate: input.endDate, rentalTime: '00:00:00', returnTime: '23:59:59' }]
  for (const [path, method] of [['', 'POST'], [`/${id}`, 'PUT']]) {
    const { request, events } = fixture({ bookings })
    const result = await request(path, method, input)
    assert.equal(result.status, 409)
    assert.equal(result.body.fields.machineId, 'process.error.machineConflict')
    assert.deepEqual(events, ['begin', 'rollback', 'release'])
  }
})
test('process times validate ordering and persist with the rental record', async () => {
  const values = { ...input, rentalTime: '09:30', returnTime: '17:00' }
  assert.equal(validateProcess(values).rentalTime, '09:30')
  for (const invalid of [
    { ...values, rentalTime: '24:00' },
    { ...values, returnTime: 'invalid' },
    { ...values, endDate: values.rentalDate, returnTime: '09:00' },
  ]) assert.throws(() => validateProcess(invalid), { status: 400 })
  const queries = []
  const connection = {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    execute: async (sql, params) => {
      queries.push({ sql, params })
      if (sql.includes('FROM processes WHERE machine_id')) return [[]]
      return [[{ id: 1 }]]
    },
  }
  await createProcessRepository({ getConnection: async () => connection }).save(id, validateProcess(values))
  assert.deepEqual(queries.find(({ sql }) => sql.startsWith('UPDATE processes SET rental_time')).params, ['09:30', '17:00', id])
  const result = processJson({ id: 1, rental_time: '09:30:00', return_time: '17:00:00' })
  assert.equal(result.rentalTime, '09:30')
  assert.equal(result.returnTime, '17:00')
})

test('rental and return times are independently optional and cleared times persist as NULL', async () => {
  for (const times of [{ rentalTime: '', returnTime: '' }, { rentalTime: '09:30', returnTime: '' },
    { rentalTime: '', returnTime: '08:00' }, { rentalTime: null, returnTime: null }]) {
    const values = validateProcess({ ...input, endDate: input.rentalDate, ...times })
    assert.equal(values.rentalTime, times.rentalTime || null)
    assert.equal(values.returnTime, times.returnTime || null)
    const queries = []
    const connection = {
      async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
      async execute(sql, params) {
        queries.push({ sql, params })
        if (sql.includes('FROM processes p JOIN machines')) return [[{ id: 1, process_id: id }]]
        return [sql.startsWith('SELECT id, availability_override FROM machines') ? [{ id: 1 }] : []]
      },
    }
    await createProcessRepository({ getConnection: async () => connection }).save(id, values)
    assert.deepEqual(queries.find(({ sql }) => sql.startsWith('UPDATE processes SET rental_time')).params,
      [times.rentalTime || null, times.returnTime || null, id])
  }
})
function fixture({ missingMachine = false, missingProcess = false, missingCustomer = false, customerStatus = 'enable', deletedCustomer = false, existingCustomer = false, bookings = [], endDate = input.endDate, futureRental = false, hasRentalAgreement = true } = {}) {
  let row = { id: 1, process_id: id, rental_date: input.rentalDate, end_date: input.endDate, process_created_at: '2026-11-19T09:00:00.000Z', tes_no: 'TES0001', unit_no: 'UNIT001' }
  if (existingCustomer) row = { ...row, customer_id: customerId, customer_name: 'Chan', customer_company: 'Rental Co', price: '150.50' }
  if (futureRental) row.rental_date = '9999-12-31'
  const events = []
  const connection = {
    beginTransaction: async () => { events.push('begin') },
    commit: async () => { events.push('commit') },
    rollback: async () => { events.push('rollback') },
    release: () => { events.push('release') },
    execute: async (sql, params) => {
      if (sql.startsWith('SELECT * FROM process_reports')) return [[]]
      if (sql.startsWith('UPDATE process_reports')) return [{ affectedRows: 1 }]
      if (sql.startsWith('DELETE FROM processes')) {
        assert.deepEqual(params, [id])
        const affectedRows = missingProcess || !row ? 0 : 1
        row = undefined
        return [{ affectedRows }]
      }
      if (sql.includes('FROM processes p JOIN machines')) return [[row]]
      if (sql.startsWith('INSERT INTO process_reports')) {
        const snapshot = JSON.parse(params[1])
        assert.equal(snapshot.id, row.process_id)
        assert.equal(snapshot.machine.unitNo, row.unit_no)
        return [{ affectedRows: 1 }]
      }
      if (sql.includes('FROM processes WHERE machine_id')) {
        assert.match(sql, /status = 'enable' AND id <> \?/)
        assert.match(sql, /FOR UPDATE/)
        assert.match(sql, /returned_at IS NULL/)
        assert.equal(params[0], 1)
        assert.equal(params.length, 2)
        return [bookings]
      }
      if (sql.startsWith('SELECT id, availability_override FROM machines')) {
        assert.deepEqual(params, [1])
        assert.match(sql, /deleted_at IS NULL FOR UPDATE/)
        return [missingMachine ? [] : [{ id: 1 }]]
      }
      if (sql.startsWith('SELECT id, customer_id FROM processes')) return [missingProcess ? [] : [{ id, customer_id: row?.customer_id }]]
      if (sql.startsWith('SELECT id, status, deleted_at FROM customers')) {
        assert.deepEqual(params, [customerId])
        return [missingCustomer ? [] : [{ id: customerId, status: customerStatus, deleted_at: deletedCustomer ? new Date() : null }]]
      }
      if (sql.startsWith('UPDATE processes SET updated_at')) { row = { ...row, process_updated_at: '2026-11-24T03:00:00.000Z' }; return [{ affectedRows: 1 }] }
      if (sql.startsWith('UPDATE processes SET process_label')) {
        row = { ...row, process_label: params[0] }
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('UPDATE processes SET price')) {
        row = { ...row, price: params[0] }
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('UPDATE processes SET customer_id')) {
        row = { ...row, customer_id: params[0], customer_name: 'Chan', customer_company: 'Rental Co' }
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('INSERT')) {
        assert.match(params[0], /^[0-9a-f-]{36}$/)
        assert.notEqual(params[0], id)
        assert.deepEqual(params.slice(1), [1, input.rentalDate, endDate])
        row = { ...row, process_id: params[0], end_date: params[3] }
      } else {
        assert.equal(sql, 'UPDATE processes SET machine_id = ?, rental_date = ?, end_date = ? WHERE id = ?')
        assert.deepEqual(params, [1, input.rentalDate, endDate, id])
        row = { ...row, end_date: params[2] }
      }
      return [{ affectedRows: 1 }]
    },
  }
  const db = {
    getConnection: async () => connection,
    execute: async (sql, params) => {
      if (sql.includes('returned_at = COALESCE')) {
        assert.match(sql, /end_date = CASE WHEN returned_at IS NULL THEN DATE\(DATE_ADD\(UTC_TIMESTAMP\(\), INTERVAL 8 HOUR\)\) ELSE end_date END/)
        assert.match(sql, /COALESCE\(returned_at, CURRENT_TIMESTAMP\(3\)\)/)
        assert.match(sql, /status = 'enable'/)
        assert.match(sql, /rental_date <= DATE\(DATE_ADD\(UTC_TIMESTAMP\(\), INTERVAL 8 HOUR\)\)/)
        assert.deepEqual(params, [id, JSON.stringify([{ process: { id } }])])
        assert.match(sql, /EXISTS \(SELECT 1 FROM agreements a WHERE a.kind = 'rental'/)
        if (!hasRentalAgreement || missingProcess || !row || row.process_status === 'disable' || futureRental) return [{ affectedRows: 0 }]
        row = { ...row, end_date: row.returned_at ? row.end_date : '2026-11-23', returned_at: row.returned_at ?? new Date('2026-11-23T09:00:00Z') }
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('UPDATE processes SET status')) {
        assert.equal(sql, 'UPDATE processes SET status = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?')
        assert.equal(params[1], id)
        if (missingProcess || !row) return [{ affectedRows: 0 }]
        row = { ...row, process_status: params[0] }
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('DELETE')) {
        assert.equal(sql, 'DELETE FROM processes WHERE id = ?')
        assert.deepEqual(params, [id])
        const affectedRows = missingProcess || !row ? 0 : 1
        row = undefined
        return [{ affectedRows }]
      }
      assert.match(sql, /FROM processes p JOIN machines m ON m.id = p.machine_id/)
      assert.match(sql, /DATE_FORMAT/)
      // Historical records remain readable after a machine is soft deleted.
      assert.ok(!sql.includes('deleted_at IS NULL'))
      return [missingProcess || !row ? [] : [row]]
    },
  }
  const app = createApp(db, { authenticate: async () => ({ role: 'employee', permissions: DEFAULT_PERMISSIONS }) })
  const request = (path = '', method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: `/api/processes${path}`, method, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  return { request, events }
}

test('process dates validate real calendar days, ordering, required fields and machine IDs', () => {
  assert.deepEqual(validateProcess(input), { machineId: 1, rentalDate: input.rentalDate, endDate: input.endDate })
  for (const invalid of [null, [], {}, { ...input, rentalDate: '2026-02-29' }, { ...input, endDate: '2026-11-18' }, { ...input, endDate: 'invalid' }, { ...input, rentalDate: '2026-13-01' }, { ...input, machineId: '1 OR 1=1' }]) {
    assert.throws(() => validateProcess(invalid), { status: 400 })
  }
  assert.doesNotThrow(() => validateProcess({ ...input, rentalDate: '2028-02-29', endDate: '2028-02-29' }))
})

test('process API saves a server-generated UUID and returns linked machine details and dates', async () => {
  const { request, events } = fixture()
  const result = await request('', 'POST', { ...input, id, createdAt: 'forged' })
  assert.equal(result.status, 201)
  assert.notEqual(result.body.data.id, id)
  assert.equal(result.body.data.machineId, '1')
  assert.equal(result.body.data.machine.tesNo, 'TES0001')
  assert.equal(result.body.data.machine.unitNo, 'UNIT001')
  assert.equal(result.body.data.rentalDate, input.rentalDate)
  assert.equal(result.body.data.createdAt, '2026-11-19T09:00:00.000Z')
  assert.deepEqual(events, ['begin', 'commit', 'release'])
  assert.equal((await request()).body.data.length, 1)
  assert.equal((await request(`/${result.body.data.id}`)).status, 200)
})

test('process editing preserves the UUID and creation time', async () => {
  const { request } = fixture()
  const result = await request(`/${id}`, 'PUT', input)
  assert.equal(result.status, 200)
  assert.equal(result.body.data.id, id)
  assert.equal(result.body.data.createdAt, '2026-11-19T09:00:00.000Z')
  assert.equal(result.body.data.updatedAt, '2026-11-24T03:00:00.000Z')
})

test('process updated_at migration runs once and leaves historical timestamps unknown', async () => {
  const columns = ['status', 'returned_at', 'end_date', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id']
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); columns.push('updated_at') }
    return [[]]
  } }
  await initializeProcessSchema(db)
  await initializeProcessSchema(db)
  assert.deepEqual(alterations, ['ALTER TABLE processes ADD COLUMN updated_at TIMESTAMP(3) NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(3)'])
  assert.equal(processJson({ id: 1 }).updatedAt, null)
  assert.equal(processJson({ id: 1, process_updated_at: new Date('2026-11-24T03:00:00Z') }).updatedAt, '2026-11-24T03:00:00.000Z')
})

test('missing or deleted machines and missing processes roll back without saving', async () => {
  const unavailable = fixture({ missingMachine: true })
  assert.equal((await unavailable.request('', 'POST', input)).status, 400)
  assert.deepEqual(unavailable.events, ['begin', 'rollback', 'release'])
  const missing = fixture({ missingProcess: true })
  assert.equal((await missing.request(`/${id}`, 'PUT', input)).status, 404)
  assert.deepEqual(missing.events, ['begin', 'rollback', 'release'])
  assert.equal((await missing.request(`/${id}`)).status, 404)
})

test('invalid process requests stop before SQL and the schema enforces machine relationships', async () => {
  const { request, events } = fixture()
  assert.equal((await request('/invalid')).status, 400)
  assert.equal((await request('', 'POST', {})).status, 400)
  assert.equal((await request(`/${id}`, 'PATCH')).status, 405)
  assert.equal((await request('/invalid', 'DELETE')).status, 400)
  assert.deepEqual(events, [])
  let schema
  await initializeProcessSchema({ execute: async (sql) => {
    if (sql.startsWith('SHOW COLUMNS')) return [['updated_at', 'status', 'end_date', 'returned_at', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id'].map((Field) => ({ Field }))]
    schema = sql
    return [[]]
  } })
  assert.match(schema, /id CHAR\(36\) NOT NULL PRIMARY KEY/)
  assert.match(schema, /FOREIGN KEY \(machine_id\) REFERENCES machines\(id\) ON DELETE RESTRICT/)
})

test('process status persists independently of the linked machine and can be re-enabled', async () => {
  const { request } = fixture()
  const disabled = await request(`/${id}/status`, 'PATCH', { status: 'disable' })
  assert.equal(disabled.status, 200)
  assert.equal(disabled.body.data.status, 'disable')
  assert.equal(disabled.body.data.machine.status, undefined)
  assert.equal((await request()).body.data[0].status, 'disable')
  assert.equal((await request(`/${id}`)).body.data.status, 'disable')
  assert.equal((await request(`/${id}/status`, 'PATCH', { status: 'enable' })).body.data.status, 'enable')
  for (const body of [null, {}, { status: false }, { status: 'invalid' }]) {
    assert.equal((await request(`/${id}/status`, 'PATCH', body)).status, 400)
  }
  assert.equal((await request('/invalid/status', 'PATCH', { status: 'disable' })).status, 400)
  assert.equal((await request(`/${id}/status`, 'GET')).status, 405)
  assert.equal((await fixture({ missingProcess: true }).request(`/${id}/status`, 'PATCH', { status: 'disable' })).status, 404)
})

test('process status migration adds the default once without modifying rental records', async () => {
  const columns = ['updated_at', 'id', 'end_date', 'returned_at', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id']
  const queries = []
  const db = { async execute(sql) {
    queries.push(sql)
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) columns.push('status')
    return [[]]
  } }
  await initializeProcessSchema(db)
  await initializeProcessSchema(db)
  assert.deepEqual(queries.filter((sql) => sql.startsWith('ALTER TABLE')), ["ALTER TABLE processes ADD COLUMN status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'"])
})

test('process deletion removes the rental record and returns 404 for missing records', async () => {
  const { request } = fixture()
  const result = await request(`/${id}`, 'DELETE')
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.data, { id })
  assert.deepEqual((await request()).body.data, [])
  assert.equal((await request(`/${id}`)).status, 404)
  assert.equal((await request(`/${id}`, 'DELETE')).status, 404)
  assert.equal((await fixture({ missingProcess: true }).request(`/${id}`, 'DELETE')).status, 404)
})

test('process price and customer save, list, edit and clear without altering the creation time', async () => {
  const created = await fixture().request('', 'POST', { ...input, price: '1234.50', customerId })
  assert.equal(created.status, 201)
  assert.equal(created.body.data.price, 1234.5)
  assert.deepEqual(created.body.data.customer, { id: customerId, name: 'Chan', company: 'Rental Co' })
  const { request } = fixture({ existingCustomer: true })
  assert.equal((await request()).body.data[0].price, 150.5)
  assert.equal((await request(`/${id}`)).body.data.customerId, customerId)
  const updated = await request(`/${id}`, 'PUT', { ...input, price: '0', customerId })
  assert.equal(updated.body.data.price, 0)
  assert.equal(updated.body.data.createdAt, '2026-11-19T09:00:00.000Z')
  // Older clients that omit the new fields must preserve them.
  assert.equal((await request(`/${id}`, 'PUT', input)).body.data.customerId, customerId)
  const cleared = await request(`/${id}`, 'PUT', { ...input, price: '', customerId: '' })
  assert.equal(cleared.body.data.price, null)
  assert.equal(cleared.body.data.customerId, null)
  assert.equal(cleared.body.data.customer, null)
})

test('process prices reject negative, excessive and malformed values and customer IDs', async () => {
  const { request, events } = fixture()
  for (const price of [-1, '1.234', '1000000000000', '1e3', 'NaN', {}, true, '1,000.00']) {
    const result = await request('', 'POST', { ...input, price })
    assert.equal(result.status, 400)
    assert.equal(result.body.fields.price, 'process.error.price')
  }
  assert.equal((await request('', 'POST', { ...input, customerId: 'invalid' })).status, 400)
  assert.deepEqual(events, [])
  assert.equal(validateProcess({ ...input, price: '999999999999.99' }).price, '999999999999.99')
  assert.equal(validateProcess({ ...input, price: null, customerId: null }).price, null)
})

test('unavailable customers roll back new associations and historical customers remain readable', async () => {
  for (const state of [{ missingCustomer: true }, { customerStatus: 'disable' }, { deletedCustomer: true }]) {
    const { request, events } = fixture(state)
    const result = await request('', 'POST', { ...input, price: '100', customerId })
    assert.equal(result.status, 400)
    assert.equal(result.body.fields.customerId, 'process.error.customer')
    assert.deepEqual(events, ['begin', 'rollback', 'release'])
  }
  const { request } = fixture({ existingCustomer: true, customerStatus: 'disable', deletedCustomer: true })
  assert.equal((await request(`/${id}`)).body.data.customerId, customerId)
  assert.equal((await request(`/${id}`, 'PUT', { ...input, customerId, price: '200' })).status, 200)
})

test('pricing and customer migration preserves legacy records and becomes a no-op on restart', async () => {
  const columns = ['updated_at', 'id', 'status', 'end_date', 'returned_at', 'rental_time', 'return_time']
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) {
      alterations.push(sql)
      for (const match of sql.matchAll(/ADD COLUMN (\w+)/g)) columns.push(match[1])
    }
    return [[]]
  } }
  await initializeProcessSchema(db)
  await initializeProcessSchema(db)
  assert.equal(alterations.length, 4)
  assert.match(alterations[0], /customer_id CHAR\(36\) NULL.*REFERENCES customers\(id\) ON DELETE RESTRICT/)
  assert.match(alterations[1], /price DECIMAL\(14,2\) NULL/)
  assert.match(alterations[2], /rate DECIMAL\(14,2\) NULL/)
  assert.match(alterations[3], /rate_unit VARCHAR\(6\) NULL/)
})

test('process startup widens the original price column once', async () => {
  const columns = ['updated_at', 'id', 'status', 'end_date', 'returned_at', 'rental_time', 'return_time', 'customer_id', 'rate', 'rate_unit']
    .map((Field) => ({ Field }))
  const price = { Field: 'price', Type: 'decimal(12,2)' }
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [[...columns, price]]
    if (sql.startsWith('ALTER TABLE')) {
      alterations.push(sql)
      price.Type = 'decimal(14,2)'
    }
    return [[]]
  } }
  await initializeProcessSchema(db)
  await initializeProcessSchema(db)
  assert.deepEqual(alterations, ['ALTER TABLE processes MODIFY COLUMN price DECIMAL(14,2) NULL'])
})

test('process startup migrates legacy return dates and leaves current tables unchanged', async () => {
  for (const [columns, expected] of [
    [['id', 'rental_date', 'return_date'], 'ALTER TABLE processes RENAME COLUMN return_date TO end_date'],
    [['id', 'rental_date'], 'ALTER TABLE processes ADD COLUMN end_date DATE NULL'],
    [['id', 'rental_date', 'end_date'], undefined],
  ]) {
    const alterations = []
    await initializeProcessSchema({ execute: async (sql) => {
      if (sql.startsWith('SHOW COLUMNS')) return [[...columns, 'updated_at', 'status', 'returned_at', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id'].map((Field) => ({ Field }))]
      if (sql.startsWith('ALTER TABLE')) alterations.push(sql)
      return [[]]
    } })
    assert.deepEqual(alterations, expected ? [expected] : [])
  }
})
