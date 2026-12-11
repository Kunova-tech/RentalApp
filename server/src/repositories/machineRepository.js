import { MACHINE_COLUMNS } from '../models/machineModel.js'

const NO_ACTIVE_RENTAL = ` AND NOT EXISTS (SELECT 1 FROM processes p
  WHERE p.machine_id = machines.id AND p.status = 'enable' AND p.returned_at IS NULL)`

const SELECT = `SELECT machines.*, CASE
  WHEN machines.availability_override IS NOT NULL THEN machines.availability_override
  WHEN EXISTS (SELECT 1 FROM processes p WHERE p.machine_id = machines.id
    AND p.status = 'enable' AND p.returned_at IS NULL) THEN 'rented_out'
  ELSE 'in_stock' END AS availability,
  COALESCE((SELECT SUM(p.price) FROM processes p WHERE p.machine_id = machines.id), 0) AS rental_revenue
  FROM machines`

export function createMachineRepository(db) {
  return {
    async listServiceHistory(id) {
      const [rows] = await db.execute(`SELECT history.id, CAST(history.service_date AS CHAR) AS date, history.remark
        FROM machines LEFT JOIN machine_service_history history ON history.machine_id = machines.id
        WHERE machines.id = ? AND machines.deleted_at IS NULL
        ORDER BY history.service_date DESC, history.id DESC`, [id])
      if (!rows.length) return null
      return rows.filter((row) => row.id !== null)
    },
    async addServiceRecord(id, date, remark) {
      const [result] = await db.execute(`INSERT INTO machine_service_history (machine_id, service_date, remark)
        SELECT id, ?, ? FROM machines WHERE id = ? AND deleted_at IS NULL`, [date, remark, id])
      return result.affectedRows ? { id: result.insertId, date, remark } : null
    },
    async changeAvailability(id, availability) {
      const [result] = await db.execute(`UPDATE machines SET availability_override = ? WHERE id = ? AND deleted_at IS NULL${availability ? NO_ACTIVE_RENTAL : ''}`, [availability, id])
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
    async create(values, prefix) {
      const columns = Object.values(MACHINE_COLUMNS)
      const params = values.map((value) => value ?? null)
      if (prefix !== undefined) {
        columns.push('tes_no_prefix')
        params.push(prefix)
      }
      const [result] = await db.execute(`INSERT INTO machines (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, params)
      return result.insertId
    },
    async update(id, values, availability) {
      const fields = Object.values(MACHINE_COLUMNS).map((column, index) => [column, values[index]])
      if (availability !== undefined) fields.push(['availability_override', availability])
      const updates = fields.filter(([, value]) => value !== undefined)
      const [result] = await db.execute(`UPDATE machines SET ${updates.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL${availability ? NO_ACTIVE_RENTAL : ''}`, [...updates.map(([, value]) => value), id])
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
