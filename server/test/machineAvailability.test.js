import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createMachineRepository } from '../src/repositories/machineRepository.js'
import { createMachineService } from '../src/services/machineService.js'
import { initializeMachineSchema } from '../src/database/machineSchema.js'

test('availability reflects inclusive active rentals, future bookings, disabled rentals and repairs', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`CREATE TABLE machines (id INTEGER PRIMARY KEY, is_broken INTEGER DEFAULT 0, deleted_at TEXT);
      CREATE TABLE processes (id INTEGER PRIMARY KEY, machine_id INTEGER, status TEXT, rental_date TEXT, end_date TEXT);
      INSERT INTO machines (id) VALUES (1), (2), (3), (4), (5), (6);
      INSERT INTO processes VALUES
        (1, 1, 'enable', '2026-11-20', '2026-12-19'),
        (2, 2, 'enable', '2026-11-21', '2026-12-20'),
        (3, 3, 'enable', '2026-10-20', '2026-11-19'),
        (4, 4, 'disable', '2026-11-20', '2026-12-19'),
        (5, 5, 'enable', '2026-10-21', '2026-11-20'),
        (6, 1, 'enable', '2027-01-01', '2027-01-31');`)
    const repository = createMachineRepository({ async execute(sql, params = []) {
      // Execute the production CASE/EXISTS logic with a fixed Malaysia date.
      const query = sql.replaceAll('DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))', "'2026-11-20'")
      return [db.prepare(query).all(...params)]
    } })
    const states = Object.fromEntries((await repository.list()).map((m) => [m.id, m.availability]))
    assert.deepEqual(states, { 1: 'rented_out', 2: 'pending', 3: 'in_stock', 4: 'in_stock', 5: 'rented_out', 6: 'in_stock' })
    db.exec('UPDATE machines SET is_broken = 1 WHERE id = 1')
    assert.equal((await repository.find(1)).availability, 'broken')
    db.exec('UPDATE machines SET is_broken = 0 WHERE id = 1; DELETE FROM processes WHERE machine_id = 1')
    assert.equal((await repository.find(1)).availability, 'in_stock')
    db.exec("UPDATE processes SET rental_date = '2026-11-20' WHERE machine_id = 2")
    assert.equal((await repository.find(2)).availability, 'rented_out')
    db.exec("INSERT INTO processes VALUES (7, 6, 'enable', '2026-11-19', NULL)")
    assert.equal((await repository.find(6)).availability, 'rented_out')
  } finally { db.close() }
})

test('Broken API service validates input and returns recalculated availability after repair', async () => {
  let broken = false
  const service = createMachineService({
    async changeBroken(id, value) { if (id !== 1) return 0; broken = value; return 1 },
    async find() { return { id: 1, is_broken: broken, availability: broken ? 'broken' : 'pending' } },
  })
  assert.equal((await service.changeBroken(1, { broken: true })).availability, 'broken')
  assert.equal((await service.changeBroken(1, { broken: false })).availability, 'pending')
  for (const body of [null, {}, { broken: 'false' }, { broken: 1 }]) {
    await assert.rejects(service.changeBroken(1, body), (error) => error.status === 400)
  }
  await assert.rejects(service.changeBroken(2, { broken: true }), (error) => error.status === 404)
})

test('Broken migration preserves existing machines and runs once', async () => {
  const columns = ['status', 'price_per_month']
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); columns.push('is_broken') }
    return [[]]
  } }
  await initializeMachineSchema(db)
  await initializeMachineSchema(db)
  assert.deepEqual(alterations, ['ALTER TABLE machines ADD COLUMN is_broken BOOLEAN NOT NULL DEFAULT FALSE'])
})
