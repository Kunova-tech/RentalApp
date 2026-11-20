import { randomUUID } from 'node:crypto'
import { CUSTOMER_COLUMNS } from '../models/customerModel.js'

export function createCustomerRepository(db) {
  return {
    async changeStatus(id, status) {
      const [result] = await db.execute('UPDATE customers SET status = ? WHERE id = ? AND deleted_at IS NULL', [status, id])
      return result.affectedRows
    },
    async list() {
      const [rows] = await db.execute('SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC')
      return rows
    },
    async find(id, activeOnly = true) {
      const [rows] = await db.execute(`SELECT * FROM customers WHERE id = ?${activeOnly ? ' AND deleted_at IS NULL' : ''}`, [id])
      return rows[0]
    },
    async create(values) {
      const id = randomUUID()
      const columns = ['id', ...Object.values(CUSTOMER_COLUMNS)]
      await db.execute(`INSERT INTO customers (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, [id, ...values])
      return id
    },
    async update(id, values) {
      const [result] = await db.execute(`UPDATE customers SET ${Object.values(CUSTOMER_COLUMNS).map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL`, [...values, id])
      return result.affectedRows
    },
    async remove(id) {
      const [result] = await db.execute('UPDATE customers SET deleted_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND deleted_at IS NULL', [id])
      return result.affectedRows
    },
    async restore(id) {
      const [result] = await db.execute('UPDATE customers SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL', [id])
      return result.affectedRows
    },
  }
}
