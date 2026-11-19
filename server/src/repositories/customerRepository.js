import { CUSTOMER_COLUMNS } from '../models/customerModel.js'

export function createCustomerRepository(db) {
  return {
    async list() {
      const [rows] = await db.execute('SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY id DESC')
      return rows
    },
    async find(id, activeOnly = true) {
      const [rows] = await db.execute(`SELECT * FROM customers WHERE id = ?${activeOnly ? ' AND deleted_at IS NULL' : ''}`, [id])
      return rows[0]
    },
    async create(values) {
      const columns = Object.values(CUSTOMER_COLUMNS)
      const [result] = await db.execute(`INSERT INTO customers (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
      return result.insertId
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
