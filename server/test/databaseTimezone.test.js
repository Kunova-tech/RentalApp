import assert from 'node:assert/strict'
import test from 'node:test'
import { openDatabase } from '../src/database/connection.js'

test('all pooled connections use UTC sessions to avoid applying the Malaysian offset twice', async () => {
  let connect
  const statements = []
  const pool = {
    on(event, listener) { assert.equal(event, 'connection'); connect = listener },
    async execute() { return [[]] },
    async end() {},
  }
  await openDatabase({}, (config) => { assert.equal(config.timezone, 'Z'); return pool })
  for (let index = 0; index < 2; index++) {
    connect({ query(sql, done) { statements.push(sql); done(null) } })
  }
  assert.deepEqual(statements, ["SET time_zone = '+00:00'", "SET time_zone = '+00:00'"])
  let destroyed = false
  connect({ query(sql, done) { done(new Error('timezone setup failed')) }, destroy() { destroyed = true } })
  assert.equal(destroyed, true)
})
