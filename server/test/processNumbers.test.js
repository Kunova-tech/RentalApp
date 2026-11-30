import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeProcessNumberSchema } from '../src/database/processNumberSchema.js'
import { formatProcessNumber } from '../src/utils/processNumbers.js'
import { createProcessRepository } from '../src/repositories/processRepository.js'
import { createProcessRoutes } from '../src/routes/processRoutes.js'

test('number suggestions include retained deleted reports and manual numbers without consuming a number', async () => {
  const rows = []
  const repository = createProcessRepository({ async execute(sql) {
    assert.equal(sql, 'SELECT process_label FROM process_reports')
    return [rows]
  } })
  assert.equal(await repository.nextNumber(), 'P-00001')
  rows.push({ process_label: 'P-00009' }, { process_label: 'P-100000', deleted_at: '2026-11-27' },
    { process_label: 'RENT/2026-999999' }, { process_label: 'p-00012' })
  assert.equal(await repository.nextNumber(), 'P-100001')
  assert.equal(await repository.nextNumber(), 'P-100001')
})

test('number suggestion route returns the preview before UUID validation and rejects writes', async () => {
  const route = createProcessRoutes({ nextNumber: async () => 'P-00042' })
  const res = { writeHead(status) { this.status = status }, end(body) { this.body = JSON.parse(body) } }
  assert.equal(await route({ method: 'GET' }, res, '/api/processes/next-number'), true)
  assert.equal(res.status, 200)
  assert.equal(res.body.data, 'P-00042')
  await route({ method: 'POST' }, res, '/api/processes/next-number')
  assert.equal(res.status, 405)
})

test('number migration preserves existing numbers and backfills missing legacy processes only once', async () => {
  let migrated = false
  const queries = []
  const rows = [
    { process_id: 'existing', process_number: 7, process_created_at: '2026-11-01' },
    { process_id: 'legacy', process_number: null, process_created_at: '2026-11-02' },
  ]
  const db = { async execute(sql, params) {
    queries.push(sql)
    if (sql.startsWith('SHOW COLUMNS')) return [migrated ? [{ Field: 'process_number' }, { Field: 'process_label' }] : []]
    if (sql.startsWith('ALTER TABLE')) { migrated = true; return [[]] }
    if (sql.startsWith('UPDATE')) return [{ affectedRows: 0 }]
    if (sql.startsWith('SELECT')) return [rows]
    if (sql.startsWith('INSERT')) {
      assert.equal(params[0], 'legacy')
      assert.equal(params[2], '2026-11-02')
      rows[1].process_number = 8
      return [{ affectedRows: 1 }]
    }
    throw new Error(sql)
  } }
  await initializeProcessNumberSchema(db)
  await initializeProcessNumberSchema(db)
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 2)
  assert.equal(queries.filter((sql) => sql.startsWith('INSERT')).length, 1)
  assert.match(queries.find((sql) => sql.startsWith('ALTER TABLE')), /AUTO_INCREMENT UNIQUE/)
  assert.equal(rows[0].process_number, 7)
  assert.equal(formatProcessNumber(8), 'P-00008')
  assert.equal(formatProcessNumber(100000), 'P-100000')
})
