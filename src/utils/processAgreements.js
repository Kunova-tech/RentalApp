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
  return processes.filter((process) => !process.returnedAt && malaysiaDate(process.createdAt) === today)
}

export function unassignedProcesses(processes, agreementLinks) {
  const assigned = new Set(agreementLinks.map((link) => link.processId))
  return processes.filter((process) => !process.returnedAt && !assigned.has(process.id))
}

// Only confirmed returns with a rental agreement and no return document are eligible.
export function agreedProcesses(processes, agreementLinks) {
  const assigned = new Set(agreementLinks.filter((link) => link.kind === 'rental').map((link) => link.processId))
  const documented = new Set(agreementLinks.filter((link) => link.kind === 'return').map((link) => link.processId))
  return processes.filter((process) => process.returnedAt && assigned.has(process.id) && !documented.has(process.id))
}

export function sameAgreementCustomer(first, row) {
  return first.id === row.id || Boolean(first.customerId && first.customerId === row.customerId)
}

export function returnAgreementDrafts(processes, agreements, now = new Date()) {
  const drafts = processAgreementDrafts(processes, [], now)
  if (!drafts.length) return drafts
  const sources = processes.map((process) => {
    const agreement = agreements.find((agreement) => agreement?.kind === 'rental' &&
      agreement.snapshot.items.some((item) => item.process?.id === process.id))
    const item = agreement?.snapshot.items.find((item) => item.process?.id === process.id)
    if (!item) throw new Error('The saved rental agreement could not be loaded.')
    const machine = agreement.snapshot.machines.find((machine) => machine.unitNo === item.unit) || item.process.machine
    return { agreement, item: { ...structuredClone(item), id: process.id, process: structuredClone(process) }, machine }
  })
  const snapshots = sources.map(({ agreement }) => agreement.snapshot)
  const values = Object.fromEntries([...new Set(snapshots.flatMap((snapshot) => Object.keys(snapshot.values)))].map((key) => {
    const value = snapshots[0].values[key] ?? ''
    return [key, snapshots.every((snapshot) => (snapshot.values[key] ?? '') === value) ? value : '']
  }))
  return [{ ...drafts[0],
    values: { ...values, no: '', date: malaysiaDate(now) },
    items: sources.map(({ item }) => item),
    machines: sources.map(({ machine }) => structuredClone(machine)),
  }]
}

// All selected processes become machine lines in a single agreement.
// Only shared customer and period values can fill the document-level fields.
export function processAgreementDrafts(processes, customers = [], now = new Date()) {
  if (!processes.length) return []
  if (!processes.every((row) => sameAgreementCustomer(processes[0], row))) {
    throw new Error('Agreement processes must belong to the same customer/company.')
  }
  const rows = processes
    const first = rows[0]
    const sameCustomer = rows.every((row) => row.customerId === first.customerId)
    const customer = sameCustomer ? customers.find((row) => row.id === first.customerId) || first.customer || {} : {}
    const rentalDate = rows.every((row) => row.rentalDate === first.rentalDate) ? first.rentalDate : ''
    const endDate = rows.every((row) => row.endDate === first.endDate) ? first.endDate || '' : ''
    return [{
      id: JSON.stringify(rows.map((row) => row.id)),
      label: rows.map((row) => row.machine.unitNo).join(' / '),
      values: {
        no: '', date: malaysiaDate(now), acNo: '',
        customer: customer.company || customer.name || '', hirerRegNo: customer.companyNo || '',
        address: customer.companyLocation || customer.location || '',
        pic: customer.rep || '', telNo: customer.repPhone || '',
        deliveryDate: rentalDate, hireFrom: rentalDate, hireTo: endDate,
        signOwnerTitle: 'Authorised Signatory',
      },
      machines: rows.map((row) => row.machine),
      items: rows.map((row) => ({
        id: row.id, unit: row.machine.unitNo, title: '',
        rate: row.price == null ? '' : String(row.price), per: 'rental', qty: '1',
        process: row,
      })),
    }]
}
