import { MACHINE_COLUMNS } from '../models/machineModel.js'

export function createMachineRepository(db) {
  return {
    async changeStatus(id, status) {
      const [result] = await db.execute('UPDATE machines SET status = ? WHERE id = ? AND deleted_at IS NULL', [status, id])
      return result.affectedRows
    },
    async list() {
      const [rows] = await db.execute('SELECT * FROM machines WHERE deleted_at IS NULL ORDER BY id DESC')
      return rows
    },
    async find(id, activeOnly = true) {
      const [rows] = await db.execute(`SELECT * FROM machines WHERE id = ?${activeOnly ? ' AND deleted_at IS NULL' : ''}`, [id])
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
    async update(id, values) {
      const [result] = await db.execute(`UPDATE machines SET ${Object.values(MACHINE_COLUMNS).map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL`, [...values, id])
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
