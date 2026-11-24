// Business dates use Malaysia time, regardless of the browser's time zone.
export function malaysiaDate(value = new Date()) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

export function todayProcesses(processes, now = new Date()) {
  const today = malaysiaDate(now)
  return processes.filter((process) => malaysiaDate(process.createdAt) === today)
}

// One hirer and rental period per agreement. Unassigned customers stay separate.
export function processAgreementDrafts(processes, customers = [], now = new Date()) {
  const groups = new Map()
  for (const process of processes) {
    const key = JSON.stringify([process.customerId || process.id, process.rentalDate, process.endDate])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(process)
  }
  return [...groups.entries()].map(([id, rows]) => {
    const first = rows[0]
    const customer = customers.find((row) => row.id === first.customerId) || first.customer || {}
    return {
      id,
      label: [customer.company || customer.name, first.rentalDate, first.endDate].filter(Boolean).join(' / '),
      values: {
        no: '', date: malaysiaDate(now), acNo: '',
        customer: customer.company || customer.name || '', hirerRegNo: customer.companyNo || '',
        address: customer.companyLocation || customer.location || '',
        pic: customer.rep || customer.name || '', telNo: customer.repPhone || customer.phone || '',
        deliveryDate: first.rentalDate, hireFrom: first.rentalDate, hireTo: first.endDate || '',
        signOwnerTitle: 'Authorised Signatory',
      },
      machines: rows.map((row) => row.machine),
      items: rows.map((row) => ({
        id: row.id, unit: row.machine.unitNo, title: '',
        rate: row.price == null ? '' : String(row.price), per: 'rental', qty: '1',
        process: row,
      })),
    }
  })
}
