export function createHealthRepository(db) {
  return {
    async check() { await db.execute('SELECT 1') },
  }
}
