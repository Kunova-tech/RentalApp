import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { initializeReportSchema } from '../src/database/reportSchema.js'
import { createMachineRepository } from '../src/repositories/machineRepository.js'
import { machineHasRentalConflict } from '../../src/utils/processes.js'
import { returnAgreementDrafts } from '../../src/utils/processAgreements.js'

const customerId = '00000000-0000-4000-8000-000000000002'
const deletingAccount = { id: '00000000-0000-4000-8000-000000000003', username: 'staff', name: 'Staff Member' }
const input = { machineId: '1', customerId, rentalDate: '2026-11-19', endDate: '', price: '200.50', rentalTime: '09:00' }

function fixture(t, authenticated = true, processDebug = true) {
  let actor = deletingAccount
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.function('JSON_CONTAINS', (source, candidate, path) => {
    assert.equal(path, '$.items')
    const id = JSON.parse(candidate)[0].process.id
    return Number(JSON.parse(source).items.some((item) => item.process?.id === id))
  })
  db.function('JSON_UNQUOTE', (value) => value)
  db.exec(`
    CREATE TABLE agreements (id TEXT PRIMARY KEY, kind TEXT, number TEXT UNIQUE, snapshot TEXT,
      created_by TEXT, updated_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);
    CREATE TABLE return_agreements (id TEXT PRIMARY KEY, kind TEXT, number TEXT UNIQUE, snapshot TEXT,
      created_by TEXT, updated_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);
    CREATE TABLE agreement_reports (id TEXT PRIMARY KEY, kind TEXT, number TEXT, snapshot TEXT,
      process_ids TEXT, created_by TEXT, created_at TEXT, updated_at TEXT, updated_by TEXT, deleted_at TEXT, deleted_by TEXT);
    CREATE TABLE machines (id INTEGER PRIMARY KEY, tes_no TEXT, unit_no TEXT, brand TEXT, model TEXT, purchase_date DATE, availability_override TEXT DEFAULT NULL, deleted_at TEXT);
    CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT, company TEXT, created_at TEXT, status TEXT DEFAULT 'enable', deleted_at TEXT);
    CREATE TABLE processes (id TEXT PRIMARY KEY, process_label TEXT, machine_id INTEGER, customer_id TEXT, price NUMERIC, rate NUMERIC, rate_unit TEXT,
      rental_date TEXT, end_date TEXT, rental_time TEXT, return_time TEXT, returned_at TEXT,
      status TEXT DEFAULT 'enable', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT);
    CREATE TABLE process_reports (process_number INTEGER PRIMARY KEY AUTOINCREMENT, process_label TEXT COLLATE NOCASE UNIQUE, id TEXT NOT NULL UNIQUE, snapshot TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT, deleted_by TEXT);
    INSERT INTO machines (id, tes_no, unit_no, brand, model) VALUES (1, 'TES0001', 'UNIT001', 'Brand', 'Model');
  `)
  db.prepare('INSERT INTO customers (id, name, company) VALUES (?, ?, ?)').run(customerId, 'Chan', 'Rental Co')
  const execute = async (sql, params = []) => {
    if (sql === 'SELECT DATABASE() AS database_name') return [[{ database_name: 'rentalapp' }]]
    if (sql.startsWith('SELECT GET_LOCK')) return [[{ acquired: 1 }]]
    if (sql.startsWith('SELECT RELEASE_LOCK')) return [[{ released: 1 }]]
    // Run the production queries against SQLite with only dialect differences translated.
    const query = sql.replaceAll(' FOR UPDATE', '')
      .replaceAll('DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))', "'2026-11-23'")
      .replaceAll('CURRENT_TIMESTAMP(3)', 'CURRENT_TIMESTAMP')
      .replace(/DATE_FORMAT\(([^,]+), '%Y-%m-%d'\)/g, "strftime('%Y-%m-%d', $1)")
    const statement = db.prepare(query)
    if (query.trimStart().startsWith('SELECT')) return [statement.all(...params)]
    const result = statement.run(...params)
    return [{ affectedRows: result.changes, insertId: result.lastInsertRowid }]
  }
  const connection = {
    execute,
    async beginTransaction() { db.exec('BEGIN') },
    async commit() { db.exec('COMMIT') },
    async rollback() { db.exec('ROLLBACK') },
    release() {},
  }
  const app = createApp({ execute, getConnection: async () => connection }, { processDebug, authenticate: async () => {
    if (!authenticated) throw Object.assign(new Error('Sign in required.'), { status: 401 })
    return { role: 'employee', permissions: DEFAULT_PERMISSIONS, ...actor }
  } })
  const request = (path, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: path, method, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  const saveRental = (processId) => db.prepare('INSERT INTO agreements (id, kind, snapshot) VALUES (?, ?, ?)')
    .run(processId, 'rental', JSON.stringify({ items: [{ process: { id: processId } }] }))
  return { db, request, saveRental, machines: createMachineRepository({ execute }), setActor(user) { actor = user } }
}

test('Process debug off blocks direct access for employees and Super Admin while agreements still update rentals', async (t) => {
  const { request, setActor, machines } = fixture(t, true, false)
  const id = '00000000-0000-4000-8000-000000000040'
  const processId = '00000000-0000-4000-8000-000000000041'
  for (const role of ['employee', 'super_admin']) {
    setActor({ ...deletingAccount, role })
    assert.equal((await request('/api/processes')).status, 403)
    assert.equal((await request('/api/processes', 'POST', input)).status, 403)
    assert.equal((await request(`/api/processes/${processId}`, 'PUT', input)).status, 403)
    assert.equal((await request(`/api/processes/${processId}/return`, 'PATCH')).status, 403)
    assert.equal((await request('/api/reports')).status, 403)
    assert.equal((await request(`/api/reports/${processId}`, 'DELETE')).status, 403)
  }
  const snapshot = {
    values: { no: 'RENTAL-040', hireFrom: '2026-11-19', hireTo: '2026-11-22' },
    items: [{ id: processId, machineId: '1', rate: '10', per: 'day', qty: '1' }],
    machines: [], header: {}, template: [],
  }
  const rental = await request(`/api/agreements/${id}`, 'PUT', { kind: 'rental', processCompanyId: customerId, snapshot })
  assert.equal(rental.status, 200)
  assert.equal((await machines.find(1)).availability, 'rented_out')
  const returned = await request('/api/agreements/00000000-0000-4000-8000-000000000042', 'PUT', {
    kind: 'return', verifyReturns: true, snapshot: { ...rental.body.data.snapshot, sourceRentalId: id,
      values: { ...snapshot.values, no: 'RETURN-042' } },
  })
  assert.equal(returned.status, 200)
  assert.equal((await machines.find(1)).availability, 'in_stock')
})

test('Checking and Scrap persist, block rental writes, and clearing them restores automatic availability', async (t) => {
  const { db, request, machines } = fixture(t)
  for (const column of ['supplier', 'machine_condition', 'cost', 'machine_type', 'frp_value', 'engine_no', 'serial_no']) {
    db.exec(`ALTER TABLE machines ADD COLUMN ${column} TEXT`)
  }
  for (const availability of ['checking', 'scrap']) {
    const changed = await request('/api/machines/1/availability', 'PATCH', { availability })
    assert.equal(changed.status, 200)
    assert.equal(changed.body.data.availability, availability)
    assert.equal((await machines.find(1)).availability, availability)
    assert.equal((await request('/api/processes', 'POST', input)).status, 409)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM processes').get().count, 0)
  }
  const cleared = await request('/api/machines/1/availability', 'PATCH', { availability: 'in_stock' })
  assert.equal(cleared.body.data.availability, 'in_stock')
  const created = await request('/api/processes', 'POST', input)
  assert.equal(created.status, 201)
  for (const availability of ['checking', 'scrap']) {
    assert.equal((await request('/api/machines/1/availability', 'PATCH', { availability })).status, 409)
    const edited = await request('/api/machines/1', 'PUT', {
      supplier: 'Supplier', condition: 'new', cost: 1000, type: 'genset', brand: 'Brand',
      model: 'Changed', tesNo: 'TES0001', unitNo: 'UNIT001', availability,
    })
    assert.equal(edited.status, 409)
    assert.equal(db.prepare('SELECT model FROM machines WHERE id = 1').get().model, 'Model')
    assert.equal((await machines.find(1)).availability, 'rented_out')
  }
  // Legacy overrides still block rental edits until cleared.
  db.exec("UPDATE machines SET availability_override = 'checking' WHERE id = 1")
  assert.equal((await request(`/api/processes/${created.body.data.id}`, 'PUT', input)).status, 409)
  const restored = await request('/api/machines/1/availability', 'PATCH', { availability: 'in_stock' })
  assert.equal(restored.body.data.availability, 'rented_out')
  assert.equal((await request('/api/machines/1/availability', 'PATCH', { availability: 'rented_out' })).status, 400)
})

test('saving a Return Agreement confirms the return without requiring Process Edit permission', async (t) => {
  const { db, request, saveRental, setActor, machines } = fixture(t)
  const { body: { data: process } } = await request('/api/processes', 'POST', input)
  const snapshot = {
    version: 2, values: { no: '00001', hireFrom: '2026-11-19', hireTo: '2026-11-21' }, header: {}, template: [], machines: [],
    items: [{ id: process.id, process, rate: '0.00' }],
  }
  const id = '00000000-0000-4000-8000-000000000010'
  const save = (agreementId = id, document = snapshot) => request(`/api/agreements/${agreementId}`, 'PUT', {
    kind: 'return', verifyReturns: true, autoNumber: true, snapshot: document,
  })
  const sourcePath = `/api/agreements/return-source/${process.id}`
  const optionsPath = '/api/agreements/return-options'

  setActor({ ...deletingAccount, permissions: { returnAgreement: ['view'] } })
  assert.equal((await request(optionsPath)).status, 403)
  assert.equal((await request(sourcePath)).status, 403)
  setActor({ ...deletingAccount, permissions: { returnAgreement: ['view', 'create'] } })
  assert.equal((await request('/api/processes')).status, 403)
  assert.equal((await request('/api/customers')).status, 403)
  assert.equal((await save()).status, 409)
  assert.deepEqual((await request(optionsPath)).body.data.returns, [])
  assert.equal((await request(sourcePath)).status, 409)
  saveRental(process.id)
  db.prepare("UPDATE agreements SET number = '01234', snapshot = ? WHERE id = ?").run(JSON.stringify({
    ...snapshot, values: { no: '01234', customer: 'Rental Co' }, machines: [process.machine],
    items: [{ ...snapshot.items[0], unit: process.machine.unitNo, qty: '1', per: 'rental' }],
  }), process.id)
  assert.equal((await request(`/api/agreements/${process.id}`)).status, 403)
  const options = (await request(optionsPath)).body.data
  assert.equal(options.companies[0].id, customerId)
  assert.equal(options.returns[0].id, process.id)
  const source = (await request(sourcePath)).body.data
  assert.equal(source.snapshot.values.no, '')
  assert.equal(Object.hasOwn(source.snapshot.machines[0], 'cost'), false)
  const [draft] = returnAgreementDrafts(options.returns, [source])
  assert.equal(draft.items[0].machineId, options.returns[0].machine.id)
  const document = { ...snapshot, ...draft, values: { ...draft.values, ...snapshot.values } }
  const getReturnDate = () => db.prepare('SELECT returned_at FROM processes WHERE id = ?').get(process.id).returned_at
  const getProcessDetails = () => ({ ...db.prepare('SELECT rental_date, end_date, customer_id, price, rate, rate_unit FROM processes WHERE id = ?').get(process.id) })
  const previousDetails = getProcessDetails()
  const futureReturn = await save(id, { ...document, values: { ...document.values, hireTo: '2099-01-01' } })
  assert.equal(futureReturn.status, 400)
  assert.equal(futureReturn.body.fields.hireTo, 'agreement.returnHireToFuture')
  assert.equal(getReturnDate(), null)
  assert.equal((await machines.find(1)).availability, 'rented_out')
  assert.equal((await save(id, { ...document, values: { ...document.values, hireTo: '' } })).status, 400)
  db.exec("CREATE TRIGGER fail_return_agreement BEFORE INSERT ON return_agreements BEGIN SELECT RAISE(ABORT, 'save failed'); END")
  assert.equal((await save(id, document)).status, 500)
  assert.equal(getReturnDate(), null)
  assert.deepEqual(getProcessDetails(), previousDetails)
  assert.equal((await machines.find(1)).availability, 'rented_out')
  db.exec('DROP TRIGGER fail_return_agreement')
  const created = await save(id, document)
  assert.equal(created.status, 200)
  const returnedAt = getReturnDate()
  assert.equal(returnedAt, '2026-11-20 16:00:00')
  assert.equal(created.body.data.snapshot.items[0].process.endDate, '2026-11-21')
  assert.equal((await machines.find(1)).availability, 'in_stock')
  const { equipmentEditToken, ...createdWithoutToken } = created.body.data
  assert.ok(equipmentEditToken)
  assert.deepEqual((await save(id, document)).body.data, createdWithoutToken)
  assert.equal(getReturnDate(), returnedAt)
  assert.deepEqual((await request(optionsPath)).body.data.returns, [])
  assert.equal((await request(sourcePath)).status, 409)
  assert.equal((await save('00000000-0000-4000-8000-000000000011')).status, 409)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM return_agreements').get().count, 1)
  const updatedCompanyId = '00000000-0000-4000-8000-000000000032'
  db.prepare('INSERT INTO customers (id, name, company) VALUES (?, ?, ?)').run(updatedCompanyId, 'New customer', 'New Company')
  setActor({ ...deletingAccount, permissions: { returnAgreement: ['view', 'edit'] } })
  const edited = await request(`/api/agreements/${id}`, 'PUT', {
    kind: 'return', snapshot: { ...document,
      values: { ...document.values, customer: 'New Company', hireFrom: '2026-11-20', hireTo: '2026-11-22' },
      items: [{ ...document.items[0], rate: '10', per: 'day', rentalAmount: 25 }],
    },
  })
  assert.equal(edited.status, 200)
  assert.equal(edited.body.data.snapshot.items[0].process.endDate, '2026-11-22')
  assert.equal(edited.body.data.snapshot.values.terms, '3 days')
  assert.deepEqual(edited.body.data.snapshot.totals, { rental: 30, total: 30 })
  assert.deepEqual(getProcessDetails(), { rental_date: '2026-11-20', end_date: '2026-11-22', customer_id: updatedCompanyId,
    price: 30, rate: 10, rate_unit: 'day' })
  assert.equal(getReturnDate(), '2026-11-21 16:00:00')
  setActor({ ...deletingAccount, permissions: { process: ['view'], rentalAgreement: ['view', 'create', 'edit', 'delete'], agreementReport: 'manage' } })
  assert.equal((await request(`/api/agreements/${id}`)).status, 403)
  assert.equal((await request(`/api/agreement-reports/${id}`, 'DELETE')).status, 403)
  assert.equal((await request(`/api/processes/${process.id}/agreements`)).body.data.some((row) => row.kind === 'return'), false)
  const settledDetails = getProcessDetails()
  const originalRental = (await request(`/api/agreements/${process.id}`)).body.data
  const savedRental = await request(`/api/agreements/${process.id}`, 'PUT', { kind: 'rental', snapshot: {
    ...originalRental.snapshot,
    values: { ...originalRental.snapshot.values, hireFrom: '2026-11-19', hireTo: '2026-11-29', notes: 'Updated rental note' },
    items: originalRental.snapshot.items.map((item) => ({ ...item, rate: '99', per: 'week' })),
  } })
  assert.equal(savedRental.status, 200)
  assert.equal(savedRental.body.data.snapshot.values.notes, 'Updated rental note')
  assert.equal(savedRental.body.data.snapshot.items[0].rate, '99')
  assert.deepEqual(getProcessDetails(), settledDetails)
  assert.equal(getReturnDate(), '2026-11-21 16:00:00')
  setActor(deletingAccount)
  assert.equal((await request(`/api/agreement-reports/${id}`, 'DELETE')).status, 200)
  assert.equal(getReturnDate(), null)
  assert.deepEqual(getProcessDetails(), { rental_date: '2026-11-19', end_date: '2026-11-29', customer_id: customerId,
    price: 155.57, rate: 99, rate_unit: 'week' })
})

test('the Return Agreement rental picker supports partial returns and rejects equipment from other rentals', async (t) => {
  const { db, request, setActor, machines } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002'), (3, 'UNIT003')")
  const processes = []
  for (const machineId of ['1', '2', '3']) {
    const result = await request('/api/processes', 'POST', { ...input, machineId })
    assert.equal(result.status, 201)
    processes.push(result.body.data)
  }
  const [first, second, unrelated] = processes
  const rentalId = '00000000-0000-4000-8000-000000000020'
  const otherRentalId = '00000000-0000-4000-8000-000000000021'
  const firstReturnId = '00000000-0000-4000-8000-000000000022'
  const secondReturnId = '00000000-0000-4000-8000-000000000023'
  const insert = db.prepare("INSERT INTO agreements (id, kind, number, snapshot) VALUES (?, 'rental', ?, ?)")
  const seed = (id, number, rows) => insert.run(id, number, JSON.stringify({
    customerId, values: { no: number, customer: 'Rental Co', hireFrom: '2026-11-19', hireTo: '2026-11-23' },
    items: rows.map((process) => ({ process, unit: process.machine.unitNo, rate: '10', per: 'day', qty: '1' })),
    machines: rows.map(({ machine }) => machine),
  }))
  seed(rentalId, 'R-001', [first, second])
  seed(otherRentalId, 'R-002', [unrelated])
  setActor({ ...deletingAccount, permissions: { returnAgreement: ['view', 'create', 'edit'] } })
  const options = async () => (await request('/api/agreements/return-options')).body.data.sourceRentals
  const sourcePath = `/api/agreements/return-rental/${rentalId}`
  const source = (await request(sourcePath)).body.data
  assert.equal(source.customerId, customerId)
  assert.equal(source.values.customer, 'Rental Co')
  assert.equal(source.values.hireTo, '2026-11-23')
  assert.equal(source.summary.number, 'R-001')
  assert.equal(source.summary.customer, 'Rental Co')
  assert.ok(source.summary.createdAt)
  assert.equal(source.summary.hireFrom, '2026-11-19')
  assert.equal(source.summary.hireTo, '2026-11-23')
  assert.equal(source.summary.total, 20)
  assert.deepEqual(source.summary.equipment.map(({ amount, status }) => [amount, status]), [[10, 'pending'], [10, 'pending']])
  assert.deepEqual(source.equipment.map(({ item }) => item.id), [first.id, second.id])
  assert.equal((await options()).find(({ id }) => id === rentalId).count, 2)
  const setRentalDate = db.prepare('UPDATE processes SET rental_date = ? WHERE id = ?')
  setRentalDate.run('2099-01-01', second.id)
  assert.equal((await options()).find(({ id }) => id === rentalId).count, 1)
  const partiallyStarted = (await request(sourcePath)).body.data
  assert.deepEqual(partiallyStarted.equipment.map(({ item }) => item.id), [first.id])
  assert.equal(partiallyStarted.summary.equipment[1].status, 'unavailable')
  assert.equal(partiallyStarted.summary.equipment[1].startsOn, '2099-01-01')
  assert.equal((await options()).find(({ id }) => id === rentalId).startsOn, '2099-01-01')
  setRentalDate.run('2099-01-01', first.id)
  assert.equal((await options()).find(({ id }) => id === rentalId).count, 0)
  assert.deepEqual((await request(sourcePath)).body.data.equipment, [])
  setRentalDate.run(input.rentalDate, first.id)
  setRentalDate.run(input.rentalDate, second.id)

  const save = (id, items, equipmentEditToken) => request(`/api/agreements/${id}`, 'PUT', { kind: 'return', verifyReturns: true, equipmentEditToken,
    snapshot: { sourceRentalId: rentalId, values: { ...source.values, no: id }, items,
      machines: source.equipment.map(({ machine }) => machine), header: {}, template: [] },
  })
  const firstItem = source.equipment[0].item
  assert.equal((await save(firstReturnId, [{ ...firstItem, process: { id: unrelated.id } }])).status, 409)
  const firstReturn = await save(firstReturnId, [firstItem])
  assert.equal(firstReturn.status, 200)
  assert.deepEqual(firstReturn.body.data.snapshot.sourceRentalNumbers, ['R-001'])
  const token = firstReturn.body.data.equipmentEditToken
  const secondItem = source.equipment[1].item
  assert.equal((await save(firstReturnId, [firstItem, secondItem], token)).status, 200)
  assert.equal((await machines.find(2)).availability, 'in_stock')
  assert.equal((await save(firstReturnId, [firstItem], token)).status, 200)
  assert.equal((await machines.find(2)).availability, 'rented_out')
  assert.equal(db.prepare('SELECT price FROM processes WHERE id = ?').get(second.id).price, 10)
  assert.equal((await request(`/api/agreements/${firstReturnId}/lock-equipment`, 'POST', { token })).status, 200)
  const locked = await save(firstReturnId, [firstItem, secondItem], token)
  assert.equal(locked.status, 409)
  assert.equal(locked.body.fields.equipmentLocked, true)
  assert.equal((await options()).find(({ id }) => id === rentalId).count, 1)
  const partial = (await request(sourcePath)).body.data
  assert.deepEqual(partial.summary.equipment.map(({ status }) => status), ['returned', 'pending'])
  const remaining = partial.equipment
  assert.deepEqual(remaining.map(({ item }) => item.id), [second.id])
  assert.equal((await save(secondReturnId, [remaining[0].item])).status, 200)
  assert.equal((await options()).some(({ id }) => id === rentalId), false)
  assert.equal((await request(sourcePath)).status, 409)
  setActor(deletingAccount)
  const returnedAt = db.prepare('SELECT returned_at FROM processes WHERE id = ?').get(first.id).returned_at
  assert.ok(returnedAt)
  const firstReturnReport = async () => (await request('/api/agreement-reports')).body.data.find(({ id }) => id === firstReturnId)
  assert.deepEqual((await firstReturnReport()).sourceRentalNumbers, ['R-001'])
  for (const availability of ['checking', 'scrap']) {
    await machines.changeAvailability(1, availability)
    assert.equal((await firstReturnReport()).deleteBlocked, true)
    assert.equal((await firstReturnReport()).machineUnavailable, true)
    const blocked = await request(`/api/agreement-reports/${firstReturnId}`, 'DELETE')
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.fields.machineUnavailable, true)
    assert.equal(db.prepare('SELECT returned_at FROM processes WHERE id = ?').get(first.id).returned_at, returnedAt)
  }
  await machines.changeAvailability(1, null)
  assert.equal((await request(`/api/agreement-reports/${firstReturnId}`, 'DELETE')).status, 200)
  assert.deepEqual((await firstReturnReport()).sourceRentalNumbers, ['R-001'])
  assert.equal(db.prepare('SELECT returned_at FROM processes WHERE id = ?').get(first.id).returned_at, null)
  assert.equal((await machines.find(1)).availability, 'rented_out')
  assert.equal((await options()).find(({ id }) => id === rentalId).count, 1)
  const reopened = (await request(sourcePath)).body.data
  assert.deepEqual(reopened.summary.equipment.map(({ status }) => status), ['pending', 'returned'])
  assert.deepEqual(reopened.equipment.map(({ item }) => item.id), [first.id])
  const reissuedId = '00000000-0000-4000-8000-000000000024'
  assert.equal((await save(reissuedId, [reopened.equipment[0].item])).status, 200)
  assert.equal((await options()).some(({ id }) => id === rentalId), false)
  assert.equal((await machines.find(1)).availability, 'in_stock')
  const reportRow = async () => (await request('/api/agreement-reports')).body.data.find(({ id }) => id === reissuedId)
  assert.equal((await reportRow()).deleteBlocked, undefined)
  const rentedAgain = await request('/api/processes', 'POST', input)
  assert.equal(rentedAgain.status, 201)
  assert.equal((await reportRow()).deleteBlocked, true)
  assert.equal((await request(`/api/agreement-reports/${reissuedId}`, 'DELETE')).status, 409)
  assert.ok((await request(`/api/agreements/${reissuedId}`)).body.data)
  assert.equal((await request(`/api/reports/${rentedAgain.body.data.id}`, 'DELETE')).status, 200)
  assert.equal((await reportRow()).deleteBlocked, undefined)
})

test('deleting a Rental Agreement from the report deletes its linked Processes and keeps both audit records', async (t) => {
  const { db, request, machines } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002')")
  const first = (await request('/api/processes', 'POST', input)).body.data
  const second = (await request('/api/processes', 'POST', { ...input, machineId: '2' })).body.data
  const id = '00000000-0000-4000-8000-000000000035'
  const path = `/api/agreement-reports/${id}`
  const created = await request(`/api/agreements/${id}`, 'PUT', { kind: 'rental', snapshot: {
    values: { no: 'R-035', hireFrom: input.rentalDate }, header: {}, template: [], machines: [first.machine],
    items: [{ id: first.id, unit: first.machine.unitNo, process: first, rate: '10', per: 'day', qty: '1' }],
  } })
  assert.equal(created.status, 200)
  const activeRental = (await request(`/api/agreements/${id}`)).body.data.snapshot
  const returnId = '00000000-0000-4000-8000-000000000036'
  assert.equal((await request(`/api/agreements/${returnId}`, 'PUT', { kind: 'return', verifyReturns: true, snapshot: {
    ...activeRental, values: { ...activeRental.values, no: 'RETURN-036', hireTo: '2026-11-23' },
  } })).status, 200)
  const getRentalReport = async () => (await request('/api/agreement-reports')).body.data.find((row) => row.id === id)
  assert.equal((await getRentalReport()).deleteBlocked, true)
  const rejected = await request(path, 'DELETE')
  assert.equal(rejected.status, 409)
  assert.equal(rejected.body.fields.linkedReturnAgreement, true)
  assert.equal((await request(`/api/processes/${first.id}`)).status, 200)
  assert.equal((await request(`/api/agreements/${returnId}`)).body.data.id, returnId)
  assert.equal((await request(`/api/agreement-reports/${returnId}`, 'DELETE')).status, 200)
  assert.equal((await getRentalReport()).deleteBlocked, undefined)
  db.exec("CREATE TRIGGER fail_agreement_deletion BEFORE DELETE ON agreements BEGIN SELECT RAISE(ABORT, 'delete failed'); END")
  assert.equal((await request(path, 'DELETE')).status, 500)
  assert.equal((await request(`/api/processes/${first.id}`)).status, 200)
  assert.equal((await request('/api/reports')).body.data.find(({ id }) => id === first.id).deletedAt, null)
  db.exec('DROP TRIGGER fail_agreement_deletion')

  const removed = await request(path, 'DELETE')
  assert.equal(removed.status, 200)
  assert.equal(removed.body.data.deletedBy.id, deletingAccount.id)
  assert.equal((await request(`/api/agreements/${id}`)).body.data, null)
  assert.equal((await request(`/api/processes/${first.id}`)).status, 404)
  assert.equal((await request(`/api/processes/${second.id}`)).status, 200)
  assert.equal((await machines.find(1)).availability, 'in_stock')
  const report = (await request('/api/reports')).body.data.find(({ id }) => id === first.id)
  assert.ok(report.deletedAt)
  assert.equal(report.deletedBy.id, deletingAccount.id)
  assert.deepEqual((await request(path, 'DELETE')).body, removed.body)
})

test('Process price follows the agreement calculation when a rate and billing unit are set', async (t) => {
  const { request } = fixture(t)
  assert.equal((await request('/api/processes', 'POST', { ...input, rate: '100.001' })).status, 400)
  assert.equal((await request('/api/processes', 'POST', { ...input, rateUnit: 'year' })).status, 400)
  const created = await request('/api/processes', 'POST', { ...input, rate: '100.00', rateUnit: 'month' })
  assert.equal(created.status, 201)
  const path = `/api/processes/${created.body.data.id}`
  const readPricing = async () => {
    const { price, rate, rateUnit } = (await request(path)).body.data
    return [price, rate, rateUnit]
  }
  assert.deepEqual(await readPricing(), [100, 100, 'month'])
  assert.equal((await request(path, 'PUT', { ...input, endDate: '2026-12-02', rate: '25.50', rateUnit: 'week' })).status, 200)
  assert.deepEqual(await readPricing(), [51, 25.5, 'week'])
  assert.equal((await request(path, 'PUT', { ...input, rate: '', rateUnit: '' })).status, 200)
  assert.deepEqual(await readPricing(), [200.5, null, null])
})

test('machine process history includes returned rentals and excludes other machines', async (t) => {
  const { db, request, setActor } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002')")
  const first = (await request('/api/processes', 'POST', input)).body.data
  db.prepare("UPDATE processes SET returned_at = '2026-11-23 09:00:00' WHERE id = ?").run(first.id)
  const second = (await request('/api/processes', 'POST', { ...input, price: '125.75' })).body.data
  await request('/api/processes', 'POST', { ...input, machineId: '2', price: '800' })
  const path = '/api/processes?machineId=1'
  const { status, body } = await request(path)
  assert.equal(status, 200)
  assert.deepEqual(body.data.map(({ id }) => id), [second.id, first.id])
  assert.deepEqual(body.data.map(({ price }) => price), [125.75, 200.5])
  assert.equal(body.data[1].returnedAt, '2026-11-23 09:00:00')
  assert.equal(body.data[0].customerId, customerId)
  assert.equal((await request('/api/processes?machineId=invalid')).status, 400)
  setActor({ ...deletingAccount, permissions: { machine: ['view'] } })
  assert.equal((await request(path)).status, 403)
  setActor({ ...deletingAccount, permissions: { machine: 'view', process: 'view' } })
  assert.equal((await request(path)).status, 200)
  setActor({ ...deletingAccount, permissions: { machine: 'view', process: 'view', machineRentalHistory: 'none' } })
  assert.equal((await request(path)).status, 403)
  assert.equal((await request('/api/processes')).status, 200)
  setActor({ ...deletingAccount, permissions: { machine: 'view', machineRentalHistory: 'view' } })
  assert.equal((await request(path)).status, 200)
  assert.equal((await request('/api/processes')).status, 403)
  setActor({ ...deletingAccount, permissions: { machineRentalHistory: 'view' } })
  assert.equal((await request(path)).status, 403)
})

test('creating a process records its full original snapshot once, unaffected by subsequent edits', async (t) => {
  const { db, request } = fixture(t)
  const created = await request('/api/processes', 'POST', input)
  assert.equal(created.status, 201)
  const process = created.body.data
  assert.equal(db.prepare('SELECT process_label FROM processes WHERE id = ?').get(process.id).process_label, 'P-00001')
  const reports = (await request('/api/reports')).body.data
  assert.equal(reports.length, 1)
  assert.equal(reports[0].id, process.id)
  assert.equal(process.processNumber, 'P-00001')
  assert.equal(reports[0].processNumber, process.processNumber)
  assert.equal(reports[0].machine.unitNo, 'UNIT001')
  assert.equal(reports[0].customer.name, 'Chan')
  assert.equal(reports[0].price, 200.5)
  assert.equal(reports[0].rentalTime, '09:00')
  assert.equal(reports[0].endDate, null)
  assert.equal(reports[0].deletedAt, null)
  assert.equal(reports[0].deletedBy, null)
  db.exec("UPDATE machines SET unit_no = 'CHANGED'; UPDATE customers SET name = 'Changed'")
  assert.equal((await request(`/api/processes/${process.id}`, 'PUT', { ...input, price: '400' })).status, 200)
  assert.deepEqual((await request('/api/reports')).body.data, reports)
  assert.equal((await request(`/api/processes/${process.id}`)).body.data.processNumber, process.processNumber)
})

test('agreement batch creates one numbered process per machine and can be retried without duplicate reports', async (t) => {
  const { db, request, machines } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no, availability_override) VALUES (2, 'UNIT002', 'checking')")
  const items = [
    { id: '00000000-0000-4000-8000-000000000004', machineId: '1' },
    { id: '00000000-0000-4000-8000-000000000005', machineId: '2' },
  ]
  const body = { customerId, rentalDate: input.rentalDate, endDate: '', items }
  const save = (values = body) => request('/api/processes/batch', 'POST', values)

  assert.equal((await save({ ...body, items: [items[0], { ...items[1], machineId: '1' }] })).status, 400)
  assert.equal((await save()).status, 409)
  assert.equal((await request('/api/processes')).body.data.length, 0)
  assert.equal((await request('/api/reports')).body.data.length, 0)
  assert.equal((await machines.find(1)).availability, 'in_stock')

  const previous = (await request('/api/processes', 'POST', { ...input, processNumber: 'P-00020' })).body.data
  assert.equal((await request(`/api/processes/${previous.id}`, 'DELETE')).status, 200)
  db.exec("UPDATE sqlite_sequence SET seq = 100 WHERE name = 'process_reports'; UPDATE machines SET availability_override = NULL WHERE id = 2")
  assert.equal((await request('/api/processes/next-number')).body.data, 'P-00021')
  const created = await save()
  assert.equal(created.status, 201)
  assert.deepEqual(created.body.data.map(({ id, processNumber, customerId: company, endDate }) =>
    [id, processNumber, company, endDate]), [
    [items[0].id, 'P-00021', customerId, null],
    [items[1].id, 'P-00022', customerId, null],
  ])
  const stored = db.prepare(`SELECT pr.process_number, pr.process_label, pr.snapshot, p.process_label AS live_label
    FROM process_reports pr JOIN processes p ON p.id = pr.id WHERE p.id = ?`)
  for (const { id, processNumber } of created.body.data) {
    const row = stored.get(id)
    assert.ok(row.process_number > 100)
    assert.equal(row.process_label, processNumber)
    assert.equal(row.live_label, processNumber)
    assert.equal(JSON.parse(row.snapshot).processNumber, processNumber)
  }
  assert.equal((await request('/api/processes/next-number')).body.data, 'P-00023')
  assert.deepEqual((await save()).body.data, created.body.data)
  assert.equal((await save({ ...body, endDate: '2026-11-20' })).status, 409)
  assert.deepEqual((await request('/api/reports')).body.data.map((row) => row.processNumber), ['P-00022', 'P-00021', 'P-00020'])
  assert.equal((await machines.find(1)).availability, 'rented_out')
  assert.equal((await machines.find(2)).availability, 'rented_out')
})

test('a Rental Agreement can link another company’s Process and create a Process for the selected company', async (t) => {
  const { db, request, setActor } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002')")
  const agreementCompanyId = '00000000-0000-4000-8000-000000000025'
  db.prepare('INSERT INTO customers (id, name, company) VALUES (?, ?, ?)').run(agreementCompanyId, 'Tan', 'Other Rental Co')
  const process = (await request('/api/processes', 'POST', { ...input, endDate: '2026-11-30', rate: '50', rateUnit: 'week' })).body.data
  setActor({ ...deletingAccount, permissions: { rentalAgreement: ['view', 'create'] } })
  const options = async () => (await request('/api/agreements/rental-options')).body.data
  assert.deepEqual((await options()).machines.map(({ id }) => id), ['2'])
  assert.equal((await options()).rentals[0].rate, 50)
  assert.equal((await options()).rentals[0].rateUnit, 'week')
  assert.deepEqual((await options()).rentals.map(({ id, processNumber, customerId, rentalDate, endDate }) =>
    ({ id, processNumber, customerId, rentalDate, endDate })), [{
    id: process.id, processNumber: process.processNumber, customerId, rentalDate: process.rentalDate, endDate: process.endDate,
  }])
  const path = '/api/agreements/00000000-0000-4000-8000-000000000010'
  const anotherPath = '/api/agreements/00000000-0000-4000-8000-000000000011'
  const body = {
    kind: 'rental', processCompanyId: agreementCompanyId,
    snapshot: {
      version: 2, values: { no: '00001', hireFrom: process.rentalDate, hireTo: '' },
      items: [
        { id: process.id, existingProcess: true, machineId: '1', rate: '75', per: 'rental', qty: '1' },
        { id: '00000000-0000-4000-8000-000000000012', machineId: '2', rate: '100', per: 'month', qty: '1' },
      ],
      machines: [], header: {}, template: [],
    },
  }
  assert.equal((await request(path, 'PUT', { ...body, snapshot: {
    ...body.snapshot, values: { ...body.snapshot.values, hireFrom: '2026-11-20' },
  } })).status, 409)
  body.snapshot.values.hireFrom = '2026-11-20'
  Object.assign(body.snapshot.items[0], { rentalDate: process.rentalDate, endDate: process.endDate })
  const saved = await request(path, 'PUT', body)
  assert.equal(saved.status, 200)
  assert.equal(saved.body.data.snapshot.items[0].process.id, process.id)
  assert.equal(saved.body.data.snapshot.items[0].process.customerId, agreementCompanyId)
  assert.equal(saved.body.data.snapshot.values.hireFrom, '2026-11-20')
  assert.equal(saved.body.data.snapshot.items[0].process.rentalDate, '2026-11-20')
  assert.equal(saved.body.data.snapshot.values.hireTo, '')
  assert.equal(saved.body.data.snapshot.items[0].process.endDate, null)
  assert.equal(saved.body.data.snapshot.items[0].process.rate, 75)
  assert.equal(saved.body.data.snapshot.items[0].process.rateUnit, 'rental')
  assert.equal(saved.body.data.snapshot.items[1].process.machineId, '2')
  assert.equal(saved.body.data.snapshot.items[1].process.customerId, agreementCompanyId)
  assert.equal(saved.body.data.snapshot.items[1].process.rateUnit, 'month')
  const initialEditToken = saved.body.data.equipmentEditToken
  assert.ok(initialEditToken)
  const { equipmentEditToken: _createToken, ...savedWithoutToken } = saved.body.data
  assert.deepEqual((await request(path, 'PUT', body)).body.data, savedWithoutToken)
  assert.equal((await request(path)).body.data.snapshot.equipmentEditHash, undefined)
  assert.deepEqual((await options()).rentals, [])
  assert.equal((await request(anotherPath, 'PUT', body)).status, 409)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM processes').get().count, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM process_reports').get().count, 2)
  setActor(deletingAccount)
  db.exec("UPDATE machines SET unit_no = 'UNIT-UPDATED' WHERE id = 1")
  const snapshot = saved.body.data.snapshot
  const edited = await request(path, 'PUT', { kind: 'rental', snapshot: {
    ...snapshot, values: { ...snapshot.values, customer: 'Rental Co', hireTo: '2026-11-25' },
  } })
  assert.equal(edited.status, 200)
  const latest = edited.body.data.snapshot
  assert.equal(latest.customerId, customerId)
  assert.deepEqual(latest.items.map(({ process }) => [process.customerId, process.endDate]), [
    [customerId, '2026-11-25'], [customerId, '2026-11-25'],
  ])
  assert.equal(latest.items[0].unit, 'UNIT-UPDATED')
  assert.deepEqual((await request(path)).body.data.snapshot, latest)

  db.exec("INSERT INTO machines (id, unit_no) VALUES (3, 'UNIT003')")
  setActor({ ...deletingAccount, permissions: { rentalAgreement: ['view', 'edit'] } })
  assert.deepEqual((await options()).machines.map(({ id }) => id), ['3'])
  const replacement = {
    kind: 'rental', processCompanyId: agreementCompanyId, equipmentEditToken: initialEditToken,
    snapshot: { ...latest, items: [latest.items[0], {
      id: '00000000-0000-4000-8000-000000000013', machineId: '3', rate: '25', per: 'rental', qty: '1',
    }] },
  }
  const replaced = await request(path, 'PUT', replacement)
  assert.equal(replaced.status, 200)
  assert.deepEqual(replaced.body.data.snapshot.items.map(({ process }) => [process.machineId, process.customerId]), [
    ['1', agreementCompanyId], ['3', agreementCompanyId],
  ])
  assert.deepEqual((await request(path, 'PUT', replacement)).body.data.snapshot, replaced.body.data.snapshot)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM processes').get().count, 2)
  const cancelled = saved.body.data.snapshot.items[1].process.id
  assert.equal(db.prepare('SELECT id FROM processes WHERE id = ?').get(cancelled), undefined)
  assert.ok(db.prepare('SELECT deleted_at FROM process_reports WHERE id = ?').get(cancelled).deleted_at)
  assert.deepEqual((await options()).machines.map(({ id }) => id), ['2'])
  assert.equal((await request(`${path}/lock-equipment`, 'POST', { token: initialEditToken })).status, 200)
  const locked = await request(path, 'PUT', replacement)
  assert.equal(locked.status, 409)
  assert.equal(locked.body.fields.equipmentLocked, true)
  const lockedSnapshot = (await request(path)).body.data.snapshot
  assert.equal((await request(path, 'PUT', { kind: 'rental', snapshot: { ...lockedSnapshot, items: [lockedSnapshot.items[0]] } })).status, 409)
  const finalized = await request(path, 'PUT', { kind: 'rental', snapshot: {
    ...lockedSnapshot, values: { ...lockedSnapshot.values, notes: 'Updated after leaving' },
  } })
  assert.equal(finalized.status, 200)
  assert.equal(finalized.body.data.snapshot.values.notes, 'Updated after leaving')
})

test('saving a Rental Agreement updates dates and pricing on linked Processes', async (t) => {
  const { db, request } = fixture(t)
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002'), (3, 'UNIT003')")
  const first = (await request('/api/processes', 'POST', { ...input, endDate: '2026-11-30' })).body.data
  const second = (await request('/api/processes', 'POST', {
    ...input, machineId: '2', rentalDate: '2026-11-21', endDate: '2026-12-02',
  })).body.data
  const path = '/api/agreements/00000000-0000-4000-8000-000000000010'
  const body = {
    kind: 'rental', processCompanyId: customerId,
    snapshot: {
      version: 2, values: { no: '00001', hireFrom: '', hireTo: '', deliveryDate: '2026-11-23' },
      items: [first, second].map(({ id, machineId, rentalDate, endDate }) => ({
        id, machineId, existingProcess: true, rentalDate, endDate, rate: '1', per: 'day', qty: '1',
      })).concat({ id: '00000000-0000-4000-8000-000000000012', machineId: '3', rate: '100', per: 'rental', qty: '1' }),
      machines: [], header: {}, template: [],
    },
  }
  assert.equal((await request(path, 'PUT', body)).status, 400)
  body.snapshot.values.hireFrom = '2026-11-23'
  body.snapshot.values.hireTo = '2026-12-24'
  const result = await request(path, 'PUT', body)
  assert.equal(result.status, 200)
  const { values, items } = result.body.data.snapshot
  assert.equal(values.hireFrom, '2026-11-23')
  assert.equal(values.hireTo, '2026-12-24')
  assert.deepEqual(items.slice(0, 2).map(({ process }) => process.price), [32, 32])
  assert.deepEqual(items.map(({ process }) => [process.rentalDate, process.endDate]), [
    ['2026-11-23', '2026-12-24'], ['2026-11-23', '2026-12-24'], ['2026-11-23', '2026-12-24'],
  ])

  const processes = (await request('/api/processes')).body.data
  for (const linked of [first, second]) {
    const { rentalDate, endDate, price } = processes.find(({ id }) => id === linked.id)
    assert.deepEqual([rentalDate, endDate, price], ['2026-11-23', '2026-12-24', 32])
  }
})

test('Rental Agreement Create generates Processes atomically without granting manual Process writes or Agreement Edit', async (t) => {
  const { db, request, setActor } = fixture(t)
  setActor({ ...deletingAccount, permissions: { process: ['view'], rentalAgreement: ['view', 'create'] } })
  assert.equal((await request('/api/processes', 'POST', input)).status, 403)
  assert.equal((await request('/api/processes/batch', 'POST', {})).status, 403)
  assert.equal((await request('/api/customers')).status, 403)
  assert.equal((await request('/api/machines')).status, 403)
  const options = (await request('/api/agreements/rental-options')).body.data
  assert.equal(options.companies[0].id, customerId)
  assert.equal(options.machines[0].id, '1')
  assert.equal(Object.hasOwn(options.machines[0], 'cost'), false)
  const id = '00000000-0000-4000-8000-000000000010'
  const processId = '00000000-0000-4000-8000-000000000011'
  const secondProcessId = '00000000-0000-4000-8000-000000000012'
  db.exec("INSERT INTO machines (id, unit_no) VALUES (2, 'UNIT002')")
  const snapshot = {
    version: 2,
    values: { no: '00001', hireFrom: '2026-11-01', hireTo: '2026-11-29', customer: 'Rental Co', mobDemob: '20' },
    items: [
      { id: processId, machineId: '1', unit: 'old unit', rate: '800.00', per: 'month', qty: '1' },
      { id: secondProcessId, machineId: '2', unit: 'UNIT002', rate: '75.00', per: 'rental', qty: '1' },
    ],
    machines: [], header: {}, template: [], totals: { rental: 848.33, total: 868.33 },
  }
  const save = (document = snapshot) => request(`/api/agreements/${id}`, 'PUT', {
    kind: 'rental', processCompanyId: customerId, autoNumber: true, snapshot: document,
  })
  // A downstream write failure must undo the process and the agreement.
  db.exec("CREATE TRIGGER reject_agreement_report BEFORE INSERT ON agreement_reports BEGIN SELECT RAISE(ABORT, 'report failure'); END")
  assert.equal((await save()).status, 500)
  for (const table of ['processes', 'process_reports', 'agreements', 'agreement_reports']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count, 0)
  }
  db.exec('DROP TRIGGER reject_agreement_report')
  const result = await save()
  assert.equal(result.status, 200)
  assert.equal(result.body.data.number, '00001')
  const document = result.body.data.snapshot
  assert.equal(document.items[0].unit, 'UNIT001')
  assert.equal(document.items[0].rate, '800.00')
  assert.equal(document.items[0].process.id, processId)
  assert.deepEqual(document.items.map((item) => item.process.processNumber), ['P-00001', 'P-00002'])
  assert.deepEqual(document.items.map((item) => item.process.price), [773.33, 75])
  assert.deepEqual(document.items.map(({ process }) => [process.rate, process.rateUnit]), [[800, 'month'], [75, 'rental']])
  assert.deepEqual(document.machines.map((machine) => machine.unitNo), ['UNIT001', 'UNIT002'])
  assert.deepEqual((await request(`/api/agreements/${id}`)).body.data.snapshot, document)
  assert.deepEqual(JSON.parse(db.prepare('SELECT process_ids FROM agreement_reports WHERE id = ?').get(id).process_ids), ['P-00001', 'P-00002'])

  const replay = await save({ ...snapshot, values: { ...snapshot.values, customer: 'Changed after saving' } })
  assert.deepEqual(replay.body.data.snapshot, result.body.data.snapshot)
  assert.equal(replay.body.data.equipmentEditToken, undefined)
  const processes = (await request('/api/processes')).body.data
  assert.equal(processes.length, 2)
  assert.equal(processes.find((row) => row.id === processId).price, 773.33)
  assert.equal(processes.find((row) => row.id === processId).rate, 800)
  assert.equal(processes.find((row) => row.id === processId).rateUnit, 'month')
  assert.equal(processes.find((row) => row.id === secondProcessId).price, 75)
  assert.equal((await request(`/api/processes/${processId}`, 'PUT', input)).status, 403)
  assert.equal((await request(`/api/processes/${processId}`, 'DELETE')).status, 403)
  assert.equal((await request(`/api/processes/${processId}/agreements`)).body.data[0].id, id)
  assert.equal((await request(`/api/agreements/${id}`, 'PUT', { kind: 'rental', snapshot: document })).status, 403)
  setActor(deletingAccount)
  const machineRevenue = async () => Object.fromEntries((await request('/api/machines')).body.data.map((row) => [row.id, row.rentalRevenue]))
  assert.deepEqual(await machineRevenue(), { 1: 773.33, 2: 75 })
  assert.equal((await request('/api/reports')).body.data.find((row) => row.id === processId).price, 773.33)

  const edited = { ...document, items: [
    { ...document.items[0], rate: '900' },
    { ...document.items[1], rate: '' },
  ] }
  assert.equal((await request(`/api/agreements/${id}`, 'PUT', { kind: 'rental', snapshot: edited })).status, 400)
  assert.equal((await request(`/api/processes/${processId}`)).body.data.price, 773.33)
  assert.equal((await request(`/api/processes/${secondProcessId}`)).body.data.price, 75)
  edited.items[1].rate = '0.00'
  assert.equal((await request(`/api/agreements/${id}`, 'PUT', { kind: 'rental', snapshot: edited })).status, 200)
  assert.equal((await request(`/api/processes/${processId}`)).body.data.price, 870)
  assert.equal((await request(`/api/processes/${secondProcessId}`)).body.data.price, 0)
  assert.equal((await request('/api/reports')).body.data.find((row) => row.id === processId).price, 773.33)
  assert.equal((await request(`/api/processes/${processId}/return`, 'PATCH')).status, 200)
  assert.deepEqual(await machineRevenue(), { 1: 870, 2: 0 })

  db.exec("INSERT INTO machines (id, unit_no) VALUES (3, 'UNIT003')")
  const existing = (await request('/api/processes', 'POST', { ...input, machineId: '3' })).body.data
  setActor({ ...deletingAccount, permissions: { process: ['view'], rentalAgreement: ['view', 'create'] } })
  const linked = { ...snapshot, values: { ...snapshot.values, no: '00002' },
    items: [{ id: existing.id, unit: existing.machine.unitNo, process: existing, rate: '50', per: 'rental', qty: '1' }] }
  const linkedPath = '/api/agreements/00000000-0000-4000-8000-000000000013'
  assert.equal((await request(linkedPath, 'PUT', { kind: 'rental', snapshot: linked })).status, 200)
  assert.equal((await request(linkedPath)).body.data.snapshot.items[0].process.id, existing.id)
  assert.equal((await request('/api/processes')).body.data.length, 3)
  assert.equal((await request('/api/agreements/00000000-0000-4000-8000-000000000014', 'PUT', {
    kind: 'rental', snapshot: { ...linked, values: { ...linked.values, no: '00003' } },
  })).status, 409)
})

test('process reports record the authenticated creator, ignore supplied creators and preserve the name across edits and deletion', async (t) => {
  const { request, setActor } = fixture(t)
  const created = await request('/api/processes', 'POST', { ...input, createdBy: { id: 'fake', name: 'Fake' } })
  assert.equal(created.status, 201)
  const id = created.body.data.id
  const expected = { id: deletingAccount.id, name: deletingAccount.name }
  assert.deepEqual((await request('/api/reports')).body.data[0].createdBy, expected)
  setActor({ id: '00000000-0000-4000-8000-000000000004', name: 'Editor' })
  assert.equal((await request(`/api/processes/${id}`, 'PUT', input)).status, 200)
  assert.equal((await request(`/api/processes/${id}`, 'DELETE')).status, 200)
  const report = (await request('/api/reports')).body.data[0]
  assert.deepEqual(report.createdBy, expected)
  assert.equal(report.deletedBy.name, 'Editor')
})

test('user-entered process IDs persist on edit and report, reject duplicates and survive deletion', async (t) => {
  const { db, request } = fixture(t)
  const label = db.prepare('SELECT process_label FROM processes WHERE id = ?')
  const first = (await request('/api/processes', 'POST', { ...input, processNumber: 'P-99999' })).body.data
  assert.equal(first.processNumber, 'P-99999')
  assert.equal(label.get(first.id).process_label, first.processNumber)
  const edited = (await request(`/api/processes/${first.id}`, 'PUT', { ...input, processNumber: 'CUSTOM/2026-01' })).body.data
  assert.equal(edited.processNumber, 'CUSTOM/2026-01')
  assert.equal(label.get(first.id).process_label, edited.processNumber)
  assert.equal((await request(`/api/processes/${first.id}`, 'DELETE')).status, 200)
  const duplicate = await request('/api/processes', 'POST', { ...input, processNumber: 'custom/2026-01' })
  assert.equal(duplicate.status, 409)
  assert.equal(duplicate.body.fields.processNumber, 'process.error.numberDuplicate')
  assert.equal((await request('/api/processes')).body.data.length, 0)
  const second = (await request('/api/processes', 'POST', { ...input, processNumber: ' NEW-002 ' })).body.data
  assert.equal(second.processNumber, 'NEW-002')
  assert.equal((await request(`/api/processes/${second.id}`, 'PUT', { ...input, processNumber: edited.processNumber })).status, 409)
  assert.equal(label.get(second.id).process_label, second.processNumber)
  const reports = (await request('/api/reports')).body.data
  assert.equal(reports.find((row) => row.id === first.id).processNumber, edited.processNumber)
  assert.equal(reports.find((row) => row.id === second.id).processNumber, second.processNumber)
})

test('unreturned machines block creates on all dates and become selectable after confirmation', async (t) => {
  const { request, saveRental } = fixture(t)
  const first = { ...input, endDate: '2026-11-20' }
  const booking = (await request('/api/processes', 'POST', first)).body.data
  const selected = { ...input, rentalDate: '2026-11-20', endDate: '2026-11-21', rentalTime: '23:00' }
  const rentals = (await request('/api/processes')).body.data
  assert.equal(machineHasRentalConflict('1', selected, rentals), true)
  assert.equal(machineHasRentalConflict('1', first, rentals, booking.id), false)
  const rejected = await request('/api/processes', 'POST', selected)
  assert.equal(rejected.status, 409)
  assert.equal(rejected.body.fields.machineId, 'process.error.machineConflict')
  const later = { ...input, rentalDate: '2026-11-21', endDate: '2026-11-22' }
  assert.equal(machineHasRentalConflict('1', later, rentals), true)
  assert.equal((await request('/api/processes', 'POST', later)).status, 409)
  saveRental(booking.id)
  assert.equal((await request(`/api/processes/${booking.id}/return`, 'PATCH')).status, 200)
  const returned = (await request('/api/processes')).body.data
  assert.equal(machineHasRentalConflict('1', later, returned), false)
  const second = await request('/api/processes', 'POST', later)
  assert.equal(second.status, 201)
  assert.equal((await request(`/api/processes/${second.body.data.id}`, 'PUT', selected)).status, 200)
  assert.equal((await request('/api/processes')).body.data.length, 2)
})

test('rentals without a return date mark machines rented and block other creates and edits until returned', async (t) => {
  const { request, machines, saveRental } = fixture(t)
  const earlier = { ...input, rentalDate: '2026-11-01', endDate: '2026-11-02' }
  const existing = (await request('/api/processes', 'POST', earlier)).body.data
  saveRental(existing.id)
  assert.equal((await request(`/api/processes/${existing.id}/return`, 'PATCH')).status, 200)
  const open = { ...input, rentalDate: '2026-12-01', endDate: '' }
  const created = await request('/api/processes', 'POST', open)
  assert.equal(created.status, 201)
  const booking = created.body.data
  assert.equal((await machines.find(1)).availability, 'rented_out')
  const rentals = (await request('/api/processes')).body.data
  for (const selected of [earlier, { ...earlier, rentalDate: '2027-01-01', endDate: '2027-01-02' }]) {
    assert.equal(machineHasRentalConflict('1', selected, rentals, existing.id), true)
    assert.equal((await request('/api/processes', 'POST', selected)).status, 409)
    assert.equal((await request(`/api/processes/${existing.id}`, 'PUT', selected)).status, 409)
  }
  assert.equal(machineHasRentalConflict('1', open, rentals, booking.id), false)
  assert.equal((await request(`/api/processes/${booking.id}`, 'PUT', open)).status, 200)
  assert.equal(machineHasRentalConflict('1', earlier, [{ ...booking, status: 'disable' }]), false)
  assert.equal((await request(`/api/processes/${booking.id}`, 'PUT', { ...open, rentalDate: input.rentalDate })).status, 200)
  saveRental(booking.id)
  assert.equal((await request(`/api/processes/${booking.id}/return`, 'PATCH')).status, 200)
  assert.equal((await machines.find(1)).availability, 'in_stock')
  const available = (await request('/api/processes')).body.data
  assert.equal(machineHasRentalConflict('1', earlier, available), false)
  assert.equal((await request('/api/processes', 'POST', earlier)).status, 201)
})

test('deleting from reports records the authenticated account and preserves the first deletion audit', async (t) => {
  const { request, machines, setActor } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  assert.equal((await machines.find(1)).availability, 'rented_out')
  const removed = await request(`/api/reports/${process.id}`, 'DELETE', { deletedBy: { username: 'forged-account' } })
  assert.equal(removed.status, 200)
  assert.ok(removed.body.data.deletedAt)
  assert.deepEqual(removed.body.data.deletedBy, { id: deletingAccount.id, name: deletingAccount.name })
  assert.equal(removed.body.data.deletedBy.username, undefined)
  assert.equal(removed.body.data.machine.unitNo, 'UNIT001')
  assert.equal((await request(`/api/processes/${process.id}`)).status, 404)
  assert.deepEqual((await request('/api/processes')).body.data, [])
  assert.equal((await machines.find(1)).availability, 'in_stock')
  assert.deepEqual((await request('/api/reports')).body.data, [removed.body.data])
  setActor({ ...deletingAccount, username: 'another-account', name: 'Another Staff' })
  assert.deepEqual((await request(`/api/reports/${process.id}`, 'DELETE')).body.data, removed.body.data)
})

test('deleting a process directly also preserves and marks its report', async (t) => {
  const { request } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  assert.equal((await request(`/api/processes/${process.id}`, 'DELETE')).status, 200)
  const reports = (await request('/api/reports')).body.data
  assert.equal(reports.length, 1)
  assert.ok(reports[0].deletedAt)
  assert.deepEqual(reports[0].deletedBy, { id: deletingAccount.id, name: deletingAccount.name })
})

test('a report creation failure rolls back the new process as well', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { db, request } = fixture(t)
  db.exec("CREATE TRIGGER fail_report BEFORE INSERT ON process_reports BEGIN SELECT RAISE(ABORT, 'Report insert failed'); END")
  assert.equal((await request('/api/processes', 'POST', input)).status, 500)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM processes').get().count, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM process_reports').get().count, 0)
})

test('a report deletion-marking failure rolls back process deletion', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { db, request } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  db.exec("CREATE TRIGGER fail_report BEFORE UPDATE ON process_reports BEGIN SELECT RAISE(ABORT, 'Report update failed'); END")
  assert.equal((await request(`/api/reports/${process.id}`, 'DELETE')).status, 500)
  assert.equal((await request(`/api/processes/${process.id}`)).status, 200)
  assert.equal((await request('/api/reports')).body.data[0].deletedAt, null)
  assert.equal((await request('/api/reports')).body.data[0].deletedBy, null)
})

test('reports require authentication and reject malformed IDs, missing records and unsupported methods', async (t) => {
  const { request } = fixture(t)
  assert.equal((await request('/api/reports/invalid', 'DELETE')).status, 400)
  assert.equal((await request(`/api/reports/${customerId}`, 'DELETE')).status, 404)
  assert.equal((await request('/api/reports', 'POST', {})).status, 405)
  assert.equal((await request(`/api/reports/${customerId}`, 'PUT', {})).status, 405)
  const anonymous = fixture(t, false)
  assert.equal((await anonymous.request('/api/reports')).status, 401)
  assert.equal((await anonymous.request(`/api/reports/${customerId}`, 'DELETE')).status, 401)
})

test('report schema is additive and has no cascading dependency on processes', async () => {
  const queries = []
  const columns = []
  const db = { async execute(sql) {
    queries.push(sql)
    if (sql.startsWith('SHOW COLUMNS')) return [columns]
    if (sql.startsWith('ALTER TABLE')) columns.push({ Field: 'deleted_by' })
    return [[]]
  } }
  await initializeReportSchema(db)
  const query = queries[0]
  assert.match(query, /CREATE TABLE IF NOT EXISTS process_reports/)
  assert.match(query, /snapshot JSON NOT NULL/)
  assert.match(query, /deleted_at TIMESTAMP\(3\) NULL DEFAULT NULL/)
  assert.doesNotMatch(query, /FOREIGN KEY|ON DELETE/)
  assert.match(query, /deleted_by JSON NULL/)
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 1)
  await initializeReportSchema(db)
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 1)
})

test('legacy deleted reports keep an unknown deleting account on repeated deletes', async (t) => {
  const { db, request } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  db.prepare('DELETE FROM processes WHERE id = ?').run(process.id)
  db.prepare("UPDATE process_reports SET deleted_at = '2026-11-23 10:00:00' WHERE id = ?").run(process.id)
  const removed = await request(`/api/reports/${process.id}`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.equal(removed.body.data.deletedBy, null)
  assert.equal(removed.body.data.deletedAt, '2026-11-23 10:00:00')
})

test('process update timestamps persist on edit, return and status changes while reports retain original snapshots', async (t) => {
  const { db, request, saveRental } = fixture(t)
  const created = (await request('/api/processes', 'POST', input)).body.data
  assert.ok(created.updatedAt)
  const original = (await request('/api/reports')).body.data[0]
  saveRental(created.id)
  const resetTimestamp = () => db.prepare("UPDATE processes SET updated_at = '2000-01-01 00:00:00' WHERE id = ?").run(created.id)
  for (const [path, method, body] of [
    [`/api/processes/${created.id}`, 'PUT', { ...input, price: '500', updatedAt: 'forged' }],
    [`/api/processes/${created.id}/status`, 'PATCH', { status: 'disable' }],
    [`/api/processes/${created.id}/status`, 'PATCH', { status: 'enable' }],
    [`/api/processes/${created.id}/return`, 'PATCH', {}],
  ]) {
    resetTimestamp()
    const result = await request(path, method, body)
    assert.equal(result.status, 200)
    assert.notEqual(result.body.data.updatedAt, '2000-01-01 00:00:00')
    assert.notEqual(result.body.data.updatedAt, 'forged')
    assert.equal(result.body.data.createdAt, created.createdAt)
    assert.equal((await request(`/api/processes/${created.id}`)).body.data.updatedAt, result.body.data.updatedAt)
  }
  assert.deepEqual((await request('/api/reports')).body.data[0], original)
})

test('confirm return releases the machine after a Rental Agreement is saved for that Process', async (t) => {
  const { request, saveRental, machines } = fixture(t)
  const booking = (await request('/api/processes', 'POST', input)).body.data
  const originalReport = (await request('/api/reports')).body.data
  assert.equal((await machines.find(1)).availability, 'rented_out')
  assert.equal((await request(`/api/processes/${booking.id}/return`, 'PATCH')).status, 409)
  saveRental('another-process')
  assert.equal((await request(`/api/processes/${booking.id}/return`, 'PATCH')).status, 409)
  assert.equal((await machines.find(1)).availability, 'rented_out')
  saveRental(booking.id)
  const returned = await request(`/api/processes/${booking.id}/return`, 'PATCH')
  assert.equal(returned.status, 200)
  assert.ok(returned.body.data.returnedAt)
  assert.equal((await machines.find(1)).availability, 'in_stock')
  assert.deepEqual((await request('/api/reports')).body.data, originalReport)
})
