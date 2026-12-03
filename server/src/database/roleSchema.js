import { DEFAULT_PERMISSIONS, DEFAULT_ROLE_ID } from '../../../src/utils/permissions.js'

export async function initializeRoleSchema(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS employee_roles (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    permissions JSON NOT NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
  await db.execute('INSERT IGNORE INTO employee_roles (id, name, permissions) VALUES (?, ?, ?)',
    [DEFAULT_ROLE_ID, 'Employee', JSON.stringify(DEFAULT_PERMISSIONS)])
  const [columns] = await db.execute("SHOW COLUMNS FROM employees LIKE 'role_id'")
  if (!columns.length) {
    try {
      await db.execute(`ALTER TABLE employees
        ADD COLUMN role_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
        ADD CONSTRAINT employees_role_fk FOREIGN KEY (role_id) REFERENCES employee_roles(id)`)
    } catch (error) {
      if (error.code !== 'ER_DUP_FIELDNAME') throw error
    }
  }
}
