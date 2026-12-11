import { rentalAgreementDateError, rentalPeriodUnits } from './rentalPeriod.js'
import { PROCESS_PRICE_INPUT, PROCESS_RATE_UNITS } from './processes.js'

export function validAgreementRate(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0
  if (typeof value !== 'string') return false
  return /^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(value.trim())
    && Number.isFinite(Number(value.replace(/,/g, '')))
}

const toNumber = (value) => {
  const number = Number(String(value ?? '').replace(/[,\s]/g, ''))
  return Number.isFinite(number) ? number : 0
}

export function agreementCharges(items, values, prorate, kind = 'rental') {
  const calculateReturnPeriod = kind === 'return' && Boolean(values.hireTo) && !rentalAgreementDateError(values)
  const useRentalAmounts = kind === 'return' && !calculateReturnPeriod
  const fixedAmounts = useRentalAmounts && items.some((item) => Number.isFinite(item.rentalAmount))
  const usePeriod = prorate || calculateReturnPeriod
  if (!usePeriod && !fixedAmounts) {
    const amounts = items.map((item) => toNumber(item.rate) * toNumber(item.qty))
    const rental = amounts.reduce((sum, amount) => sum + amount, 0)
    return { amounts, rental, total: rental + toNumber(values.mobDemob) }
  }
  const hireFrom = values.hireFrom || values.deliveryDate
  const lineCents = items.map((item) => {
    if (useRentalAmounts && Number.isFinite(item.rentalAmount)) return Math.round(item.rentalAmount * 100)
    const units = usePeriod ? rentalPeriodUnits(item.per, hireFrom, values.hireTo) : 1
    return Math.round(Math.round(toNumber(item.rate) * 100) * toNumber(item.qty) * units)
  })
  const rentalCents = lineCents.reduce((sum, cents) => sum + cents, 0)
  return {
    amounts: lineCents.map((cents) => cents / 100),
    rental: rentalCents / 100,
    total: (rentalCents + Math.round(toNumber(values.mobDemob) * 100)) / 100,
  }
}

export function processPriceFromRate({ rate, rateUnit, rentalDate, endDate }) {
  if (!validAgreementRate(rate) || !PROCESS_PRICE_INPUT.test(String(rate)) || !PROCESS_RATE_UNITS.includes(rateUnit)) return null
  const { rental } = agreementCharges([{ rate, per: rateUnit, qty: 1 }], { hireFrom: rentalDate, hireTo: endDate }, true)
  return rental.toFixed(2)
}
