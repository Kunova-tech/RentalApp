// Keep the user-facing IDs in report history even after a process is deleted.
export async function agreementProcessIds(db, snapshot) {
  const processes = [...new Map((snapshot.items || [])
    .filter((item) => item.process?.id)
    .map((item) => [item.process.id, item.process])).values()]
  if (!processes.length) return []
  const missing = processes.filter((process) => !process.processNumber)
  const labels = new Map()
  if (missing.length) {
    const [rows] = await db.execute(`SELECT id, process_label FROM process_reports WHERE id IN (${missing.map(() => '?').join(', ')})`,
      missing.map((process) => process.id))
    for (const row of rows) labels.set(row.id, row.process_label)
  }
  return [...new Set(processes.map((process) => process.processNumber || labels.get(process.id)).filter(Boolean))]
}
