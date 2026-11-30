export function validRentalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01') return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export const rentalDateInput = (value = '') => value ?? ''

export function rentalDateFromInput(value) {
  const date = value.trim()
  return /^\d{0,4}(-\d{0,2}(-\d{0,2})?)?$/.test(date) ? date : null
}

export function rentalPeriodsOverlap(first, second) {
  return Boolean(first.rentalDate && second.rentalDate) &&
    (!second.endDate || first.rentalDate <= second.endDate) &&
    (!first.endDate || second.rentalDate <= first.endDate)
}

export function machineHasRentalConflict(machineId, _values, processes, excludeId) {
  return processes.some((rental) => rental.id !== excludeId && rental.status !== 'disable' && !rental.returnedAt &&
    rental.machineId === machineId)
}

export function processErrors(values) {
  const errors = {}
  if (values.processNumber !== undefined && (typeof values.processNumber !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(values.processNumber.trim()))) errors.processNumber = 'process.error.number'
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
