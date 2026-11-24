import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { openDatabase } from '../src/database/connection.js'
import { MACHINE_COLUMNS, machineJson } from '../src/models/machineModel.js'
import { machineId, validateMachine } from '../src/validators/machineValidator.js'
import { machineChanged, machineProblem, machineValues } from '../../src/utils/machines.js'
import { machineApi } from '../../src/api/machineApi.js'

const machine = { supplier: "Chan's Machinery", condition: 'new', cost: 75000, type: 'genset', brand: 'Denyo', model: 'DCA-200', frpValue: null, tesNo: 'TES0001', unitNo: 'TES-G45-001', engineNo: '', serialNo: '' }
const row = (values = machine) => ({ id: 1, ...Object.fromEntries(Object.entries(MACHINE_COLUMNS).map(([field, column]) => [column, values[field]])) })

function fixture(t, steps) {
  const app = createApp({ execute: async (sql, params) => {
    const step = steps.shift()
    assert.ok(step, `Unexpected query: ${sql}`)
    assert.match(sql, step.sql)
    if (step.params) assert.deepEqual(params, step.params)
    if (step.error) throw step.error
    return [step.result]
  } }, { authenticate: async () => ({ id: 'test-employee', role: 'employee' }) })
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

test('machine validation trims text, converts money and preserves empty optional fields', () => {
  assert.deepEqual(validateMachine({ ...machine, supplier: '  Supplier  ', cost: '75,000.00', frpValue: '' }),
    ['Supplier', 'new', 75000, 'genset', 'Denyo', 'DCA-200', null, 'TES0001', 'TES-G45-001', '', ''])
  assert.equal(validateMachine({ ...machine, cost: 0, frpValue: 0 })[2], 0)
  assert.equal(validateMachine({ ...machine, cost: 9999999999.99 })[2], 9999999999.99)
  assert.equal(machineJson({ ...row(), cost: '75000.00', frp_value: '25000.00' }).frpValue, 25000)
  assert.equal(machineId('M-1001'), 1)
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
  assert.deepEqual((await request('', 'POST', custom)).body.data, { id: 'M-1001', status: 'enable', availability: 'in_stock', broken: false, ...custom })
  assert.equal((await request('/M-1001', 'PUT', edited)).body.data.type, '挖掘机')
  assert.equal((await request('')).body.data[0].model, 'Other Model')
})

test('machine validation rejects missing, malformed, excessive and unsupported values', () => {
  for (const body of [null, [], {}, { ...machine, cost: -1 }, { ...machine, cost: 1.001 },
    { ...machine, cost: Infinity }, { ...machine, cost: true }, { ...machine, cost: 10000000000 },
    { ...machine, frpValue: -1 }, { ...machine, frpValue: 'abc' }, { ...machine, condition: '' },
    { ...machine, condition: 'broken' }, { ...machine, type: 'x'.repeat(41) }, { ...machine, brand: null },
    { ...machine, tesNo: ' ' }, { ...machine, unitNo: ' ' }, { ...machine, supplier: 'x'.repeat(256) }]) {
    assert.throws(() => validateMachine(body), (error) => error.status === 400)
  }
  for (const id of ['M-1000', 'C-1001', 'M-1 OR 1=1', 'M-99999999999999999999']) assert.throws(() => machineId(id))
})

test('machine edits save Broken together with machine details and restore rental availability after repair', async (t) => {
  const request = fixture(t, [
    { sql: /^UPDATE machines SET supplier[\s\S]+is_broken = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateMachine(machine), true, 1], result: { affectedRows: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [{ ...row(), is_broken: 1, availability: 'broken' }] },
    { sql: /^UPDATE machines SET supplier[\s\S]+is_broken = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateMachine(machine), false, 1], result: { affectedRows: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [{ ...row(), is_broken: 0, availability: 'rented_out' }] },
  ])
  const broken = await request('/M-1001', 'PUT', { ...machine, broken: true })
  assert.equal(broken.status, 200)
  assert.equal(broken.body.data.broken, true)
  assert.equal(broken.body.data.availability, 'broken')
  const repaired = await request('/M-1001', 'PUT', { ...machine, broken: false })
  assert.equal(repaired.status, 200)
  assert.equal(repaired.body.data.broken, false)
  assert.equal(repaired.body.data.availability, 'rented_out')
  for (const invalid of ['true', 1, null]) {
    assert.equal((await request('/M-1001', 'PUT', { ...machine, broken: invalid })).status, 400)
  }
})

test('editing ignores amount formatting and whitespace, detects changes and ignores the current row in duplicate checks', () => {
  const original = machineValues(machine)
  assert.equal(machineChanged(original, original), false)
  assert.equal(machineChanged({ ...original, cost: '75,000.00', brand: ' Denyo ' }, original), false)
  assert.equal(machineChanged({ ...original, condition: 'used' }, original), true)
  assert.equal(machineChanged({ ...original, frpValue: '0' }, original), true)
  assert.equal(machineChanged({ ...original, brand: 'Other' }, original), true)
  const records = [{ id: 'M-1001', ...machine }]
  assert.equal(machineProblem('tesNo', 'tes0001', records, 'M-1001'), null)
  assert.equal(machineProblem('tesNo', 'tes0001', records)?.key, 'machineError.tesNoTaken')
  assert.equal(machineProblem('unitNo', 'tes-g45-001', records)?.key, 'machineError.unitNoTaken')
})

test('machine API creates, lists, reads, updates, patches condition, deletes and restores', async (t) => {
  const edited = { ...machine, model: 'Updated', frpValue: 25000 }
  const used = { ...edited, condition: 'used' }
  const request = fixture(t, [
    { sql: /^INSERT INTO machines \(supplier, machine_condition, cost, machine_type, brand, model, frp_value, tes_no, unit_no, engine_no, serial_no\) VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?\)$/, params: validateMachine(machine), result: { insertId: 1 } },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \?$/, params: [1], result: [row()] },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE deleted_at IS NULL ORDER BY id DESC$/, result: [row()] },
    { sql: /^SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [row()] },
    { sql: /^UPDATE machines SET supplier = \?, machine_condition = \?, cost = \?, machine_type = \?, brand = \?, model = \?, frp_value = \?, tes_no = \?, unit_no = \?, engine_no = \?, serial_no = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateMachine(edited), 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(edited)] },
    { sql: /^UPDATE machines SET machine_condition = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['used', 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(used)] },
    { sql: /^UPDATE machines SET deleted_at = CURRENT_TIMESTAMP\(3\) WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [] },
    { sql: /^UPDATE machines SET deleted_at = NULL WHERE id = \? AND deleted_at IS NOT NULL$/, params: [1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL/, params: [1], result: [row(used)] },
  ])
  assert.deepEqual(await request('', 'POST', machine), { status: 201, body: { data: { id: 'M-1001', status: 'enable', availability: 'in_stock', broken: false, ...machine } } })
  assert.equal((await request('')).body.data.length, 1)
  assert.equal((await request('/M-1001')).body.data.unitNo, machine.unitNo)
  const updated = await request('/M-1001', 'PUT', edited)
  assert.equal(updated.body.data.model, 'Updated')
  const patched = await request('/M-1001/condition', 'PATCH', { condition: 'used', model: 'Ignored' })
  assert.deepEqual(patched.body.data, { id: 'M-1001', status: 'enable', availability: 'in_stock', broken: false, ...used })
  assert.equal((await request('/M-1001', 'DELETE')).status, 204)
  assert.equal((await request('/M-1001')).status, 404)
  assert.deepEqual((await request('/M-1001/restore', 'POST')).body.data, { id: 'M-1001', status: 'enable', availability: 'in_stock', broken: false, ...used })
})

test('machine status can be disabled and re-enabled and persists when listing', async (t) => {
  const disabled = { ...row(), status: 'disable' }
  const request = fixture(t, [
    { sql: /^UPDATE machines SET status = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['disable', 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [disabled] },
    { sql: /SELECT [\s\S]+ FROM machines WHERE deleted_at IS NULL/, result: [disabled] },
    { sql: /^UPDATE machines SET status = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['enable', 1], result: { affectedRows: 1 } },
    { sql: /SELECT [\s\S]+ FROM machines WHERE id = \? AND deleted_at IS NULL$/, result: [row()] },
  ])
  assert.equal((await request('/M-1001/status', 'PATCH', { status: 'disable' })).body.data.status, 'disable')
  assert.equal((await request('')).body.data[0].status, 'disable')
  assert.equal((await request('/M-1001/status', 'PATCH', { status: 'enable' })).body.data.status, 'enable')
})

test('machine status rejects invalid values and missing or deleted records', async (t) => {
  const request = fixture(t, [
    { sql: /^UPDATE machines SET status = \? WHERE id = \? AND deleted_at IS NULL$/, result: { affectedRows: 0 } },
  ])
  for (const body of [null, {}, { status: false }, { status: 'invalid' }]) {
    assert.equal((await request('/M-1001/status', 'PATCH', body)).status, 400)
  }
  assert.equal((await request('/invalid/status', 'PATCH', { status: 'disable' })).status, 400)
  assert.equal((await request('/M-1001/status', 'GET')).status, 405)
  assert.equal((await request('/M-1001/status', 'PATCH', { status: 'disable' })).status, 404)
})

test('machine status migration adds the default once and preserves existing records', async () => {
  const { initializeMachineSchema } = await import('../src/database/machineSchema.js')
  let columns = [{ Field: 'id' }, { Field: 'price_per_month' }, { Field: 'is_broken' }]
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); columns = [...columns, { Field: 'status' }] }
    return [[]]
  } }
  await initializeMachineSchema(db)
  await initializeMachineSchema(db)
  assert.deepEqual(alterations, ["ALTER TABLE machines ADD COLUMN status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'"])
})

test('machine API rejects malformed requests before touching the database', async (t) => {
  const request = fixture(t, [])
  assert.equal((await request('', 'POST', {})).status, 400)
  assert.equal((await request('/M-1001', 'PUT', { ...machine, cost: -1 })).status, 400)
  assert.equal((await request('/M-1001/condition', 'PATCH', { condition: 'invalid' })).status, 400)
  assert.equal((await request('/invalid', 'DELETE')).status, 400)
  assert.equal((await request('/M-1001/restore')).status, 405)
  assert.equal((await request('/M-1001', 'POST', machine)).status, 405)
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
  const updated = await request('/M-1001', 'PUT', machine)
  assert.equal(updated.status, 409)
  assert.equal(updated.body.fields.unitNo.key, 'machineError.unitNoConflict')
})

test('missing and deleted machines cannot be updated, toggled, deleted or restored', async (t) => {
  const request = fixture(t, [
    { sql: /^UPDATE machines SET supplier/, result: { affectedRows: 0 } },
    { sql: /^UPDATE machines SET machine_condition/, result: { affectedRows: 0 } },
    { sql: /^UPDATE machines SET deleted_at = CURRENT_TIMESTAMP/, result: { affectedRows: 0 } },
    { sql: /^UPDATE machines SET deleted_at = NULL/, result: { affectedRows: 0 } },
  ])
  assert.equal((await request('/M-1001', 'PUT', machine)).status, 404)
  assert.equal((await request('/M-1001/condition', 'PATCH', { condition: 'used' })).status, 404)
  assert.equal((await request('/M-1001', 'DELETE')).status, 404)
  assert.equal((await request('/M-1001/restore', 'POST')).status, 404)
})

test('TES number suggestions account for reserved identifiers from deleted machines', async (t) => {
  const request = fixture(t, [
    { sql: /^SELECT tes_no FROM machines$/, result: [{ tes_no: 'TES0014' }, { tes_no: 'TES0099' }, { tes_no: 'Custom-500' }] },
    { sql: /^SELECT tes_no FROM machines$/, result: [] },
  ])
  assert.equal((await request('/next-tes-no')).body.data, 'TES0100')
  assert.equal((await request('/next-tes-no')).body.data, 'TES0001')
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
})

test('machine API client sends correct methods and preserves field errors for form retry', async (t) => {
  const calls = []
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options })
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ data: { id: 'M-1001', ...machine } })
  })
  await machineApi.list()
  await machineApi.get('M-1001')
  await machineApi.create(machine)
  await machineApi.update('M-1001', machine)
  await machineApi.condition('M-1001', 'used')
  assert.equal(await machineApi.remove('M-1001'), null)
  await machineApi.restore('M-1001')
  assert.equal(calls[2].method, 'POST')
  assert.equal(calls[3].method, 'PUT')
  assert.equal(calls[4].method, 'PATCH')
  assert.equal(calls[4].url, '/api/machines/M-1001/condition')
  assert.deepEqual(JSON.parse(calls[4].body), { condition: 'used' })
  assert.equal(calls[6].url, '/api/machines/M-1001/restore')
  mock.mock.mockImplementation(async () => Response.json({ error: 'Duplicate', fields: { unitNo: { key: 'machineError.unitNoConflict' } } }, { status: 409 }))
  await assert.rejects(machineApi.create(machine), (error) => error.status === 409 && error.fields.unitNo.key === 'machineError.unitNoConflict')
  mock.mock.mockImplementation(async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(machineApi.list(), /Failed to fetch/)
})
