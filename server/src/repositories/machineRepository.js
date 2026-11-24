import { MACHINE_COLUMNS } from '../models/machineModel.js'

// Rental dates are inclusive and interpreted in Malaysia's calendar timezone.
const TODAY = 'DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))'
const SELECT = `SELECT machines.*, CASE
  WHEN machines.is_broken = 1 THEN 'broken'
  WHEN EXISTS (SELECT 1 FROM processes p WHERE p.machine_id = machines.id
    AND p.status = 'enable' AND p.returned_at IS NULL
    AND (p.end_date IS NULL OR p.rental_date <= ${TODAY})) THEN 'rented_out'
  WHEN EXISTS (SELECT 1 FROM processes p WHERE p.machine_id = machines.id
    AND p.status = 'enable' AND p.returned_at IS NULL AND p.rental_date > ${TODAY}) THEN 'pending'
  ELSE 'in_stock' END AS availability FROM machines`

export function createMachineRepository(db) {
  return {
    async changeBroken(id, broken) {
      const [result] = await db.execute('UPDATE machines SET is_broken = ? WHERE id = ? AND deleted_at IS NULL', [broken, id])
      return result.affectedRows
    },
    async changeStatus(id, status) {
      const [result] = await db.execute('UPDATE machines SET status = ? WHERE id = ? AND deleted_at IS NULL', [status, id])
      return result.affectedRows
    },
    async list() {
      const [rows] = await db.execute(`${SELECT} WHERE deleted_at IS NULL ORDER BY id DESC`)
      return rows
    },
    async find(id, activeOnly = true) {
      const [rows] = await db.execute(`${SELECT} WHERE id = ?${activeOnly ? ' AND deleted_at IS NULL' : ''}`, [id])
      return rows[0]
    },
    async listTesNumbers() {
      const [rows] = await db.execute('SELECT tes_no FROM machines')
      return rows.map((row) => row.tes_no)
    },
    async create(values) {
      const columns = Object.values(MACHINE_COLUMNS)
      const [result] = await db.execute(`INSERT INTO machines (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
      return result.insertId
    },
    async update(id, values, broken) {
      const columns = [...Object.values(MACHINE_COLUMNS), ...(broken === undefined ? [] : ['is_broken'])]
      const [result] = await db.execute(`UPDATE machines SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL`, [...values, ...(broken === undefined ? [] : [broken]), id])
      return result.affectedRows
    },
    async changeCondition(id, condition) {
      const [result] = await db.execute('UPDATE machines SET machine_condition = ? WHERE id = ? AND deleted_at IS NULL', [condition, id])
      return result.affectedRows
    },
    async remove(id) {
      const [result] = await db.execute('UPDATE machines SET deleted_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND deleted_at IS NULL', [id])
      return result.affectedRows
    },
    async restore(id) {
      const [result] = await db.execute('UPDATE machines SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL', [id])
      return result.affectedRows
    },
  }
}
