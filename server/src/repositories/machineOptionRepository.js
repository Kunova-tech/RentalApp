export function createMachineOptionRepository(db) {
  const list = async () => {
    const [rows] = await db.execute('SELECT kind, name FROM machine_options ORDER BY kind, name')
    return rows
  }
  return {
    list,
    async add(kind, names) {
      await db.execute(`INSERT INTO machine_options (kind, name) VALUES ${names.map(() => '(?, ?)').join(', ')}
        ON DUPLICATE KEY UPDATE name = machine_options.name`, names.flatMap((name) => [kind, name]))
      return list()
    },
    async remove(kind, name) {
      await db.execute('DELETE FROM machine_options WHERE kind = ? AND name = ?', [kind, name])
      return list()
    },
  }
}
