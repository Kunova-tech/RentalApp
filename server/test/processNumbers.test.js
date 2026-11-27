import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeProcessNumberSchema } from '../src/database/processNumberSchema.js'
import { formatProcessNumber } from '../src/utils/processNumbers.js'

test('number migration preserves existing numbers and backfills missing legacy processes only once', async () => {
  let migrated = false
  const queries = []
  const rows = [
    { process_id: 'existing', process_number: 7, process_created_at: '2026-11-01' },
    { process_id: 'legacy', process_number: null, process_created_at: '2026-11-02' },
  ]
  const db = { async execute(sql, params) {
    queries.push(sql)
    if (sql.startsWith('SHOW COLUMNS')) return [migrated ? [{ Field: 'process_number' }] : []]
    if (sql.startsWith('ALTER TABLE')) { migrated = true; return [[]] }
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
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 1)
  assert.equal(queries.filter((sql) => sql.startsWith('INSERT')).length, 1)
  assert.match(queries.find((sql) => sql.startsWith('ALTER TABLE')), /AUTO_INCREMENT UNIQUE/)
  assert.equal(rows[0].process_number, 7)
  assert.equal(formatProcessNumber(8), 'P-00008')
  assert.equal(formatProcessNumber(100000), 'P-100000')
})
