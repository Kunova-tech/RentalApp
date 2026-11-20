export async function initializeProcessSchema(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS processes (
    id CHAR(36) NOT NULL PRIMARY KEY,
    machine_id INT UNSIGNED NOT NULL,
    rental_date DATE NOT NULL,
    end_date DATE NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT processes_machine_fk FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE RESTRICT,
    INDEX processes_machine_dates (machine_id, rental_date, end_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}
