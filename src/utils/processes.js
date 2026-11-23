export function validRentalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01') return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function rentalPeriodsOverlap(first, second) {
  return Boolean(first.rentalDate && second.rentalDate) &&
    (!second.endDate || first.rentalDate <= second.endDate) &&
    (!first.endDate || second.rentalDate <= first.endDate)
}

export function machineHasRentalConflict(machineId, values, processes, excludeId) {
  return processes.some((rental) => rental.id !== excludeId && rental.status !== 'disable' && !rental.returnedAt &&
    rental.machineId === machineId && rentalPeriodsOverlap(values, rental))
}

// Full months run from the rental day to the day before its next anniversary.
// Clamp anniversaries to month-end without drifting the original rental day.
// Remaining calendar days use their own month's daily rate; round only once.
export function rentalPrice(monthlyPrice, rentalDate, returnDate) {
  if (monthlyPrice == null || monthlyPrice === '' || !Number.isFinite(Number(monthlyPrice)) || Number(monthlyPrice) < 0 ||
    !validRentalDate(rentalDate) || !validRentalDate(returnDate) || returnDate < rentalDate) return null
  const cursor = new Date(`${rentalDate}T00:00:00Z`)
  const end = new Date(`${returnDate}T00:00:00Z`)
  const startYear = cursor.getUTCFullYear()
  const startMonth = cursor.getUTCMonth()
  const startDay = cursor.getUTCDate()
  const endExclusive = end.getTime() + 86400000
  let total = 0
  for (let month = 1; ; month++) {
    const anniversary = new Date(Date.UTC(startYear, startMonth + month, 1))
    const lastDay = new Date(Date.UTC(startYear, startMonth + month + 1, 0)).getUTCDate()
    anniversary.setUTCDate(Math.min(startDay, lastDay))
    if (anniversary.getTime() > endExclusive) break
    total += Number(monthlyPrice)
    cursor.setTime(anniversary.getTime())
  }
  while (cursor <= end) {
    const nextMonth = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
    const daysInMonth = (nextMonth - Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1)) / 86400000
    const days = (Math.min(nextMonth.getTime(), endExclusive) - cursor) / 86400000
    total += Number(monthlyPrice) * days / daysInMonth
    cursor.setTime(nextMonth.getTime())
  }
  return total.toFixed(2)
}

export function processErrors(values) {
  const errors = {}
  if (!validRentalDate(values.rentalDate)) errors.rentalDate = 'process.error.rentalDate'
  if (values.endDate != null && values.endDate !== '' && !validRentalDate(values.endDate)) errors.endDate = 'process.error.endDate'
  if (values.endDate && !errors.rentalDate && !errors.endDate && values.endDate < values.rentalDate) errors.endDate = 'process.error.dateOrder'
  for (const key of ['rentalTime', 'returnTime']) {
    if (values[key] != null && values[key] !== '' &&
      (typeof values[key] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(values[key]))) errors[key] = 'process.error.time'
  }
  if (!errors.endDate && !errors.rentalDate && !errors.rentalTime && !errors.returnTime && values.rentalTime && values.returnTime && values.endDate === values.rentalDate && values.returnTime < values.rentalTime) errors.returnTime = 'process.error.timeOrder'
  if (!values.machineId) errors.machineId = 'process.error.machine'
  if (values.price !== undefined && values.price !== null && values.price !== '' &&
    ((typeof values.price !== 'string' && typeof values.price !== 'number') || !/^\d{1,10}(\.\d{1,2})?$/.test(String(values.price)))) errors.price = 'process.error.price'
  if (values.customerId !== undefined && values.customerId !== null && values.customerId !== '' &&
    (typeof values.customerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(values.customerId))) errors.customerId = 'process.error.customer'
  return errors
}
