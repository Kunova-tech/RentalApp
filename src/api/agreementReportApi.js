import { demoAgreementReports } from '../demodata/demoAgreementReports'

// Agreements for the Agreement Report page.
// For now this returns demo data: the server cannot list agreements yet.
// When it can, fetch the list here and map each agreement to the same fields:
//   { id, kind, number, createdAt, createdBy: { name }, customer, units: [unitNo], hireFrom, hireTo, total }
// (customer / hireFrom / hireTo come from snapshot.values, units from snapshot.items, total from snapshot.totals.total)
// Demo rows live in memory: a delete lasts until the page is reloaded.
let demoRows = null

export const agreementReportApi = {
  isDemo: true,
  async list() {
    demoRows ??= demoAgreementReports()
    return demoRows
  },
  // Marks the agreement deleted; it stays in the report (shown in red) with who deleted it and when
  async remove(id, user) {
    const row = { ...demoRows.find((r) => r.id === id), deletedAt: new Date().toISOString(), deletedBy: { name: user?.name || '' } }
    demoRows = demoRows.map((r) => (r.id === id ? row : r))
    return row
  },
}
