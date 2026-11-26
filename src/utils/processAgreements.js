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

// Return documents start from processes with a saved rental agreement.
// Include returned processes too, so their return paperwork can still be prepared.
export function agreedProcesses(processes, agreementLinks) {
  const assigned = new Set(agreementLinks.filter((link) => link.kind === 'rental').map((link) => link.processId))
  return processes.filter((process) => assigned.has(process.id))
}

export function sameAgreementCustomer(first, row) {
  return first.id === row.id || Boolean(first.customerId && first.customerId === row.customerId)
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
        pic: '', telNo: '',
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
