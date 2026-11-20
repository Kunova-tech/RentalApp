import { randomUUID } from 'node:crypto'

export async function initializeEmployeeSchema(db, env = process.env) {
  await db.execute(`CREATE TABLE IF NOT EXISTS employees (
    id CHAR(36) NOT NULL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    username VARCHAR(80) NOT NULL UNIQUE,
    password_hash VARCHAR(200) NOT NULL,
    role ENUM('super_admin', 'employee') NOT NULL DEFAULT 'employee',
    status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  const [statusColumns] = await db.execute("SHOW COLUMNS FROM employees LIKE 'status'")
  if (!statusColumns.length) await db.execute("ALTER TABLE employees ADD COLUMN status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'")
  const [roles] = await db.execute("SHOW COLUMNS FROM employees LIKE 'role'")
  if (roles[0] && !roles[0].Type.includes('super_admin')) {
    await db.execute("ALTER TABLE employees MODIFY COLUMN role ENUM('super_admin', 'admin', 'employee') NOT NULL DEFAULT 'employee'")
  }
  await db.execute(`CREATE TABLE IF NOT EXISTS employee_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    employee_id CHAR(36) NOT NULL,
    expires_at TIMESTAMP(3) NOT NULL,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  // Local operator configuration provisions the Super Admin; no public setup API.
  if (env.SUPER_ADMIN_USERNAME && env.SUPER_ADMIN_PASSWORD_HASH) {
    const username = env.SUPER_ADMIN_USERNAME.trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9._@+-]{2,79}$/.test(username) || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(env.SUPER_ADMIN_PASSWORD_HASH)) {
      throw new Error('Invalid Super Admin account configuration.')
    }
    const [rows] = await db.execute('SELECT id, role FROM employees WHERE username = ?', [username])
    if (rows.length && rows[0].role !== 'super_admin') throw new Error('Configured Super Admin username belongs to another role.')
    if (!rows.length) {
      await db.execute("INSERT INTO employees (id, name, username, password_hash, role) VALUES (?, ?, ?, ?, 'super_admin')", [randomUUID(), 'Super Admin', username, env.SUPER_ADMIN_PASSWORD_HASH])
    }
  }
}
