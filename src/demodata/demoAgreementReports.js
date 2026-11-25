// Demo data for the Agreement Report page (design only).
// One row per agreement submitted from a process. Dates are counted back from
// today so the quick choices (Today, This Week…) always show something.
// The backend team will replace this with real agreements.

const at = (daysAgo, hour, minute) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}
const day = (daysAgo) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function demoAgreementReports() {
  return [
    { id: 'A-1009', kind: 'rental', number: '00009', createdAt: at(0, 10, 12), createdBy: { name: 'Super Admin' },
      customer: 'ST Machinery Trading Sdn Bhd', units: ['TES-G45-001', 'TES-FD-200-001'], hireFrom: day(0), hireTo: day(-30), total: 3450 },
    { id: 'A-1008', kind: 'return', number: '00008', createdAt: at(0, 15, 40), createdBy: { name: 'Super Admin' },
      customer: 'Mega Build Construction Sdn Bhd', units: ['TES-AC-185-001'], hireFrom: day(31), hireTo: day(0), total: 1200 },
    { id: 'A-1007', kind: 'rental', number: '00007', createdAt: at(1, 9, 5), createdBy: { name: 'Super Admin' },
      customer: 'Sinar Logistics Sdn Bhd', units: ['TES-FG-50'], hireFrom: day(1), hireTo: '', total: 2800 },
    { id: 'A-1006', kind: 'rental', number: '00006', createdAt: at(3, 14, 22), createdBy: { name: 'Super Admin' },
      customer: 'Harbour Events Co.', units: ['TES-G45-002', 'TES-G45-003', 'TES-G60-001'], hireFrom: day(2), hireTo: day(-5), total: 4200 },
    { id: 'A-1005', kind: 'return', number: '00005', createdAt: at(9, 11, 48), createdBy: { name: 'Super Admin' },
      customer: 'Bayu Marine Services Sdn Bhd', units: ['TES-R-001'], hireFrom: day(40), hireTo: day(9), total: 5600 },
    { id: 'A-1004', kind: 'rental', number: '00004', createdAt: at(36, 16, 30), createdBy: { name: 'Super Admin' },
      customer: 'GreenFarm Agritech Sdn Bhd', units: ['TES-FE-15'], hireFrom: day(36), hireTo: day(6), total: 1900 },
  ]
}
