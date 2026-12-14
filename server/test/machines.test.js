import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { openDatabase } from '../src/database/connection.js'
import { MACHINE_COLUMNS, machineJson } from '../src/models/machineModel.js'
import { machineId, validateMachine } from '../src/validators/machineValidator.js'
import { machineChanged, machineProblem, machineValues } from '../../src/utils/machines.js'
import { machineApi } from '../../src/api/machineApi.js'

const machine = { supplier: "Chan's Machinery", condition: 'new', cost: 75000, type: 'genset', brand: 'Denyo', model: 'DCA-200', frpValue: null, tesNo: 'TES0001', unitNo: 'TES-G45-001', engineNo: '', serialNo: '', purchaseDate: '2026-02-28' }
const row = (values = machine) => ({ id: 1, ...Object.fromEntries(Object.entries(MACHINE_COLUMNS).map(([field, column]) => [column, values[field]])) })

function fixture(t, steps, permissions = DEFAULT_PERMISSIONS) {
  const app = createApp({ execute: async (sql, params) => {
    const step = steps.shift()
    assert.ok(step, `Unexpected query: ${sql}`)
    assert.match(sql, step.sql)
    if (step.params) assert.deepEqual(params, step.params)
    if (step.error) throw step.error
    return [step.result]
  } }, { authenticate: async () => ({ id: 'test-employee', role: 'employee', permissions }) })
  t.after(() => assert.equal(steps.length, 0, 'Every expected database query was executed'))
  return (path, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { method, url: '/api/machines' + path, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, {
      writeHead(code) { status = code },
      end(data) { resolve({ status, body: data ? JSON.parse(data) : null }) },
    })
  })
}

test('Machine Create can add service records and Machine View can read them', async (t) => {
  const record = { id: 3, date: '2026-12-10', remark: 'Changed engine oil' }
  const request = fixture(t, [
    { sql: /LEFT JOIN machine_service_history/, params: [1], result: [{ id: null, date: null, remark: null }] },
    { sql: /INSERT INTO machine_service_history/, params: [record.date, record.remark, 1], result: { affectedRows: 1, insertId: 3 } },
    { sql: /ORDER BY history.service_date DESC, history.id DESC/, params: [1], result: [record] },
    { sql: /LEFT JOIN machine_service_history/, params: [2], result: [] },
    { sql: /INSERT INTO machine_service_history/, params: [record.date, record.remark, 2], result: { affectedRows: 0 } },
  ], { machine: ['view', 'create'] })
  assert.deepEqual(await request('/1/service-history'), { status: 200, body: { data: [] } })
  assert.equal((await request('/1/service-history', 'POST', { date: '2026-02-30', remark: record.remark })).status, 400)
  assert.equal((await request('/1/service-history', 'POST', { date: record.date, remark: '   ' })).status, 400)
  assert.deepEqual(await request('/1/service-history', 'POST', { date: record.date, remark: '  Changed engine oil  ' }),
    { status: 201, body: { data: record } })
  assert.deepEqual(await request('/1/service-history'), { status: 200, body: { data: [record] } })
  assert.equal((await request('/2/service-history')).status, 404)
  assert.equal((await request('/2/service-history', 'POST', record)).status, 404)
  assert.equal((await request('/1/service-history/3', 'PUT', record)).status, 403)
  assert.equal((await request('/1/service-history/3', 'DELETE')).status, 403)
})

test('Machine View alone can read service history but cannot add records or machines', async (t) => {
  const request = fixture(t, [
    { sql: /LEFT JOIN machine_service_history/, params: [1], result: [{ id: null, date: null, remark: null }] },
  ], { machine: 'view' })
  assert.equal((await request('/1/service-history')).status, 200)
  assert.equal((await request('/1/service-history', 'POST', { date: '2026-12-10', remark: 'Service' })).status, 403)
  assert.equal((await request('', 'POST', machine)).status, 403)
})

test('service records can be edited and deleted only under their own machine', async (t) => {
  const record = { id: 3, date: '2026-12-10', remark: 'Changed filter' }
  const request = fixture(t, [
    { sql: /UPDATE machine_service_history[\s\S]+machines.deleted_at IS NULL/, params: [record.date, record.remark, 1, 3], result: { affectedRows: 1 } },
    { sql: /UPDATE machine_service_history/, params: [record.date, record.remark, 2, 3], result: { affectedRows: 0 } },
    { sql: /DELETE history FROM machine_service_history/, params: [2, 3], result: { affectedRows: 0 } },
    { sql: /DELETE history FROM machine_service_history[\s\S]+machines.deleted_at IS NULL/, params: [1, 3], result: { affectedRows: 1 } },
  ], { machine: ['view', 'edit', 'delete'] })
  assert.equal((await request('/1/service-history/3', 'PUT', { ...record, remark: '' })).status, 400)
  assert.deepEqual(await request('/1/service-history/3', 'PUT', record), { status: 200, body: { data: record } })
  assert.equal((await request('/2/service-history/3', 'PUT', record)).status, 404)
  assert.equal((await request('/2/service-history/3', 'DELETE')).status, 404)
  assert.equal((await request('/1/service-history/3', 'DELETE')).status, 204)
})

test('Machine Edit can update service records but cannot create or delete them', async (t) => {
  const record = { id: 3, date: '2026-12-10', remark: 'Changed filter' }
  const request = fixture(t, [
    { sql: /UPDATE machine_service_history/, params: [record.date, record.remark, 1, 3], result: { affectedRows: 1 } },
  ], { machine: ['view', 'edit'] })
  assert.equal((await request('/1/service-history/3', 'PUT', record)).status, 200)
  assert.equal((await request('/1/service-history', 'POST', record)).status, 403)
  assert.equal((await request('/1/service-history/3', 'DELETE')).status, 403)
})

test('service history denies both reading and writing without Machine View', async (t) => {
  const request = fixture(t, [], { machine: 'none' })
  assert.equal((await request('/1/service-history')).status, 403)
  assert.equal((await request('/1/service-history', 'POST', { date: '2026-12-10', remark: 'Service' })).status, 403)
})

test('machine validation trims text, converts money and preserves empty optional fields', () => {
  assert.deepEqual(validateMachine({ ...machine, supplier: '  Supplier  ', cost: '75,000.00', frpValue: '' }),
    ['Supplier', 'new', 75000, 'genset', 'Denyo', 'DCA-200', null, 'TES0001', 'TES-G45-001', '', '', '2026-02-28'])
  assert.equal(validateMachine({ ...machine, purchaseDate: undefined }).at(-1), undefined)
  assert.equal(validateMachine({ ...machine, purchaseDate: '' }).at(-1), null)
  assert.equal(machineJson({ ...row(), purchase_date: new Date('2026-02-28T00:00:00Z') }).purchaseDate, '2026-02-28')
  assert.equal(validateMachine({ ...machine, cost: 0, frpValue: 0 })[2], 0)
  assert.equal(validateMachine({ ...machine, cost: 9999999999.99 })[2], 9999999999.99)
  assert.equal(machineJson({ ...row(), cost: '75000.00', frp_value: '25000.00' }).frpValue, 25000)
  assert.equal(machineId('1'), 1)
  assert.equal(machineId('4294967295'), 4294967295)
  assert.throws(() => machineId('4294967296'))
  assert.throws(() => machineId('M-1004'))
})

test('custom type, brand and model save on create and edit and remain readable', async (t) => {
  const custom = { ...machine, type: 'Excavator', brand: 'Custom Brand', model: 'Custom Model' }
  const edited = { ...custom, type: '挖掘机', brand: 'Other Brand', model: 'Other Model' }
  const request = fixture(t, [
    { sql: /^INSERT INTO machines/, params: validateMachine(custom), result: { insertId: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \?$/, result: [row(custom)] },
    { sql: /^UPDATE machines SET supplier/, params: [...validateMachine(edited), 1], result: { affectedRows: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [row(edited)] },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE deleted_at IS NULL/, result: [row(edited)] },
  ])
  assert.deepEqual((await request('', 'POST', custom)).body.data, { id: '1', availability: 'in_stock', ...custom })
  assert.equal((await request('/1', 'PUT', edited)).body.data.type, '挖掘机')
  assert.equal((await request('')).body.data[0].model, 'Other Model')
})

test('machine creation stores a normalized No prefix and later edits preserve it', async (t) => {
  const created = { ...machine, tesNo: 'AC-0016' }
  const edited = { ...created, model: 'Updated' }
  const request = fixture(t, [
    { sql: /^INSERT INTO machines \([^)]*, tes_no_prefix\)/, params: [...validateMachine(created), 'AC-'], result: { insertId: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \?$/, result: [{ ...row(created), tes_no_prefix: 'AC-' }] },
    { sql: /^UPDATE machines SET supplier/, params: [...validateMachine(edited), 1], result: { affectedRows: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [{ ...row(edited), tes_no_prefix: 'AC-' }] },
  ])
  assert.equal((await request('', 'POST', { ...created, tesNoPrefix: '123' })).status, 400)
  assert.equal((await request('', 'POST', { ...created, tesNoPrefix: ' ac- ' })).body.data.tesNoPrefix, 'AC-')
  assert.equal((await request('/1', 'PUT', edited)).body.data.tesNoPrefix, 'AC-')
})

test('machine validation rejects missing, malformed, excessive and unsupported values', () => {
  for (const body of [null, [], {}, { ...machine, cost: -1 }, { ...machine, cost: 1.001 },
    { ...machine, cost: Infinity }, { ...machine, cost: true }, { ...machine, cost: 10000000000 },
    { ...machine, frpValue: -1 }, { ...machine, frpValue: 'abc' }, { ...machine, condition: '' },
    { ...machine, condition: 'broken' }, { ...machine, type: 'x'.repeat(41) }, { ...machine, brand: null },
    { ...machine, tesNo: ' ' }, { ...machine, unitNo: ' ' }, { ...machine, supplier: 'x'.repeat(256) },
    { ...machine, purchaseDate: '2026-02-30' }]) {
    assert.throws(() => validateMachine(body), (error) => error.status === 400)
  }
  for (const id of ['0', 'C-1001', 'M-1 OR 1=1', 'M-99999999999999999999']) assert.throws(() => machineId(id))
})

test('machine edits save Checking and Scrap and restore automatic rental availability', async (t) => {
  const request = fixture(t, [
    ...['checking', 'scrap', null].flatMap((availability) => [
      { sql: /^UPDATE machines SET supplier[\s\S]+availability_override = \? WHERE id = \? AND deleted_at IS NULL/, params: [...validateMachine(machine), availability, 1], result: { affectedRows: 1 } },
      { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [{ ...row(), availability_override: availability, availability: availability ?? 'rented_out' }] },
    ]),
  ])
  for (const availability of ['checking', 'scrap', 'in_stock']) {
    const result = await request('/1', 'PUT', { ...machine, availability })
    assert.equal(result.status, 200)
    assert.equal(result.body.data.availability, availability === 'in_stock' ? 'rented_out' : availability)
  }
  for (const availability of ['broken', 'pending', 'rented_out', true, null]) {
    assert.equal((await request('/1', 'PUT', { ...machine, availability })).status, 400)
  }
})

test('editing ignores amount formatting and whitespace, detects changes and ignores the current row in duplicate checks', () => {
  const original = machineValues(machine)
  assert.equal(machineChanged(original, original), false)
  assert.equal(machineChanged({ ...original, cost: '75,000.00', brand: ' Denyo ' }, original), false)
  assert.equal(machineChanged({ ...original, condition: 'used' }, original), true)
  assert.equal(machineChanged({ ...original, frpValue: '0' }, original), true)
  assert.equal(machineChanged({ ...original, brand: 'Other' }, original), true)
  const records = [{ id: '1', ...machine }]
  assert.equal(machineProblem('tesNo', 'tes0001', records, '1'), null)
  assert.equal(machineProblem('tesNo', 'tes0001', records)?.key, 'machineError.tesNoTaken')
  assert.equal(machineProblem('unitNo', 'tes-g45-001', records)?.key, 'machineError.unitNoTaken')
})

test('machine API creates, lists, reads, updates, patches condition, deletes and restores', async (t) => {
  const edited = { ...machine, model: 'Updated', frpValue: 25000, purchaseDate: '2025-12-31' }
  const used = { ...edited, condition: 'used' }
  const request = fixture(t, [
    { sql: /^INSERT INTO machines \(supplier, machine_condition, cost, machine_type, brand, model, frp_value, tes_no, unit_no, engine_no, serial_no, purchase_date\) VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?\)$/, params: validateMachine(machine), result: { insertId: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \?$/, params: [1], result: [row()] },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE deleted_at IS NULL ORDER BY id DESC$/, result: [row()] },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [row()] },
    { sql: /^UPDATE machines SET supplier = \?, machine_condition = \?, cost = \?, machine_type = \?, brand = \?, model = \?, frp_value = \?, tes_no = \?, unit_no = \?, engine_no = \?, serial_no = \?, purchase_date = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateMachine(edited), 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(edited)] },
    { sql: /^UPDATE machines SET machine_condition = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['used', 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(used)] },
    { sql: /^UPDATE machines SET deleted_at = CURRENT_TIMESTAMP\(3\) WHERE id = \? AND deleted_at IS NULL AND NOT EXISTS/, params: [1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [] },
    { sql: /^UPDATE machines SET deleted_at = NULL WHERE id = \? AND deleted_at IS NOT NULL$/, params: [1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(used)] },
  ])
  assert.deepEqual(await request('', 'POST', machine), { status: 201, body: { data: { id: '1', availability: 'in_stock', ...machine } } })
  assert.equal((await request('')).body.data.length, 1)
  assert.equal((await request('/1')).body.data.unitNo, machine.unitNo)
  const updated = await request('/1', 'PUT', edited)
  assert.equal(updated.body.data.model, 'Updated')
  assert.equal(updated.body.data.purchaseDate, edited.purchaseDate)
  const patched = await request('/1/condition', 'PATCH', { condition: 'used', model: 'Ignored' })
  assert.deepEqual(patched.body.data, { id: '1', availability: 'in_stock', ...used })
  assert.equal((await request('/1', 'DELETE')).status, 204)
  assert.equal((await request('/1')).status, 404)
  assert.deepEqual((await request('/1/restore', 'POST')).body.data, { id: '1', availability: 'in_stock', ...used })
})

test('availability is used for machines with a legacy disabled status', async (t) => {
  const request = fixture(t, [
    { sql: /SELECT [\s\S]+ FROM machines WHERE deleted_at IS NULL/, result: [{ ...row(), status: 'disable', availability: 'in_stock' }] },
  ])
  assert.deepEqual((await request('')).body.data, [{ id: '1', availability: 'in_stock', ...machine }])
  assert.equal((await request('/1/status', 'PATCH', { status: 'disable' })).status, 404)
})

test('machine schema adds missing columns without adding a status column', async () => {
  const { initializeMachineSchema } = await import('../src/database/machineSchema.js')
  let columns = [{ Field: 'id' }, { Field: 'price_per_month' }, { Field: 'availability_override' }]
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); columns = [...columns, { Field: sql.split(' ')[5] }] }
    return [[]]
  } }
  await initializeMachineSchema(db)
  await initializeMachineSchema(db)
  assert.deepEqual(alterations, [
    'ALTER TABLE machines ADD COLUMN purchase_date DATE NULL DEFAULT NULL',
    'ALTER TABLE machines ADD COLUMN tes_no_prefix VARCHAR(16) NULL DEFAULT NULL',
  ])
})

test('machine API rejects malformed requests before touching the database', async (t) => {
  const request = fixture(t, [])
  assert.equal((await request('', 'POST', {})).status, 400)
  assert.equal((await request('/1', 'PUT', { ...machine, cost: -1 })).status, 400)
  assert.equal((await request('/1/condition', 'PATCH', { condition: 'invalid' })).status, 400)
  assert.equal((await request('/invalid', 'DELETE')).status, 400)
  assert.equal((await request('/1/restore')).status, 405)
  assert.equal((await request('/1', 'POST', machine)).status, 405)
  assert.equal((await request('', 'DELETE')).status, 405)
})

test('duplicate machine identifiers become field-level conflicts for concurrent create or update', async (t) => {
  const request = fixture(t, [
    { sql: /^INSERT INTO machines/, error: { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry for key 'machines.machines_tes_no'" } },
    { sql: /^UPDATE machines/, error: { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry for key 'machines.machines_unit_no'" } },
  ])
  const created = await request('', 'POST', machine)
  assert.equal(created.status, 409)
  assert.equal(created.body.fields.tesNo.key, 'machineError.tesNoConflict')
  const updated = await request('/1', 'PUT', machine)
  assert.equal(updated.status, 409)
  assert.equal(updated.body.fields.unitNo.key, 'machineError.unitNoConflict')
})

test('missing and deleted machines cannot be updated, toggled, deleted or restored', async (t) => {
  const request = fixture(t, [
    { sql: /^UPDATE machines SET supplier/, result: { affectedRows: 0 } },
    { sql: /^UPDATE machines SET machine_condition/, result: { affectedRows: 0 } },
    { sql: /^UPDATE machines SET deleted_at = CURRENT_TIMESTAMP/, result: { affectedRows: 0 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [] },
    { sql: /^UPDATE machines SET deleted_at = NULL/, result: { affectedRows: 0 } },
  ])
  assert.equal((await request('/1', 'PUT', machine)).status, 404)
  assert.equal((await request('/1/condition', 'PATCH', { condition: 'used' })).status, 404)
  assert.equal((await request('/1', 'DELETE')).status, 404)
  assert.equal((await request('/1/restore', 'POST')).status, 404)
})

test('HW number suggestions continue legacy numbering and include deleted machines', async (t) => {
  const request = fixture(t, [
    { sql: /^SELECT tes_no FROM machines$/, result: [{ tes_no: 'HW0014' }, { tes_no: 'TES0099' }, { tes_no: 'Custom-500' }] },
    { sql: /^SELECT tes_no FROM machines$/, result: [{ tes_no: 'hw0100' }, { tes_no: 'TES0099' }] },
    { sql: /^SELECT tes_no FROM machines$/, result: [] },
    { sql: /^SELECT tes_no FROM machines$/, result: [{ tes_no: 'HW0099' }, { tes_no: 'ac-0015' }] },
    { sql: /^SELECT tes_no FROM machines$/, result: [{ tes_no: 'HW0099' }, { tes_no: '0015' }] },
  ])
  assert.equal((await request('/next-tes-no?prefix=HW')).body.data, 'HW0100')
  assert.equal((await request('/next-tes-no?prefix=HW')).body.data, 'HW0101')
  assert.equal((await request('/next-tes-no')).body.data, '0001')
  assert.equal((await request('/next-tes-no?prefix=ac-')).body.data, 'AC-0016')
  assert.equal((await request('/next-tes-no?prefix=')).body.data, '0016')
  assert.equal((await request('/next-tes-no?prefix=123')).status, 400)
})

test('database setup creates machine table with decimal money and unique identifiers', async () => {
  const queries = []
  await openDatabase({}, () => ({
    on() {},
    execute: async (sql) => { queries.push(sql); return [[]] }, end: async () => {},
  }))
  const schema = queries.find((sql) => sql.includes('CREATE TABLE IF NOT EXISTS machines'))
  assert.match(schema, /cost DECIMAL\(12,2\) NOT NULL/)
  assert.match(schema, /frp_value DECIMAL\(12,2\) NULL/)
  assert.match(schema, /UNIQUE KEY machines_tes_no \(tes_no\)/)
  assert.match(schema, /UNIQUE KEY machines_unit_no \(unit_no\)/)
  assert.match(schema, /tes_no_prefix VARCHAR\(16\) NULL/)
  assert.ok(queries.includes('ALTER TABLE machines ADD COLUMN tes_no_prefix VARCHAR(16) NULL DEFAULT NULL'))
})

test('machine API client sends correct methods and preserves field errors for form retry', async (t) => {
  const calls = []
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options })
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ data: { id: '1', ...machine } })
  })
  await machineApi.list()
  await machineApi.get('1')
  await machineApi.create(machine)
  await machineApi.update('1', machine)
  await machineApi.condition('1', 'used')
  assert.equal(await machineApi.remove('1'), null)
  await machineApi.restore('1')
  assert.equal(calls[2].method, 'POST')
  assert.equal(calls[3].method, 'PUT')
  assert.equal(calls[4].method, 'PATCH')
  assert.equal(calls[4].url, '/api/machines/1/condition')
  assert.deepEqual(JSON.parse(calls[4].body), { condition: 'used' })
  assert.equal(calls[6].url, '/api/machines/1/restore')
  mock.mock.mockImplementation(async () => Response.json({ error: 'Duplicate', fields: { unitNo: { key: 'machineError.unitNoConflict' } } }, { status: 409 }))
  await assert.rejects(machineApi.create(machine), (error) => error.status === 409 && error.fields.unitNo.key === 'machineError.unitNoConflict')
  mock.mock.mockImplementation(async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(machineApi.list(), /Failed to fetch/)
})
