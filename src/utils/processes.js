export function validRentalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01') return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function processErrors(values) {
  const errors = {}
  if (!validRentalDate(values.rentalDate)) errors.rentalDate = 'process.error.rentalDate'
  if (!validRentalDate(values.endDate)) errors.endDate = 'process.error.endDate'
  if (!errors.rentalDate && !errors.endDate && values.endDate < values.rentalDate) errors.endDate = 'process.error.dateOrder'
  for (const key of ['rentalTime', 'returnTime']) {
    if (values[key] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values[key])) errors[key] = 'process.error.time'
  }
  if (!errors.endDate && !errors.rentalDate && !errors.rentalTime && !errors.returnTime && values.endDate === values.rentalDate && values.returnTime < values.rentalTime) errors.returnTime = 'process.error.timeOrder'
  if (!values.machineId) errors.machineId = 'process.error.machine'
  if (values.price !== undefined && values.price !== null && values.price !== '' &&
    ((typeof values.price !== 'string' && typeof values.price !== 'number') || !/^\d{1,10}(\.\d{1,2})?$/.test(String(values.price)))) errors.price = 'process.error.price'
  if (values.customerId !== undefined && values.customerId !== null && values.customerId !== '' &&
    (typeof values.customerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(values.customerId))) errors.customerId = 'process.error.customer'
  return errors
}
