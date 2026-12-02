import { rentalPeriodUnits } from './rentalPeriod.js'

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

export function agreementCharges(items, values, prorate) {
  if (!prorate) {
    const amounts = items.map((item) => toNumber(item.rate) * toNumber(item.qty))
    const rental = amounts.reduce((sum, amount) => sum + amount, 0)
    return { amounts, rental, total: rental + toNumber(values.mobDemob) }
  }
  const hireFrom = values.hireFrom || values.deliveryDate
  const lineCents = items.map((item) => {
    const units = rentalPeriodUnits(item.per, hireFrom, values.hireTo)
    return Math.round(Math.round(toNumber(item.rate) * 100) * toNumber(item.qty) * units)
  })
  const rentalCents = lineCents.reduce((sum, cents) => sum + cents, 0)
  return {
    amounts: lineCents.map((cents) => cents / 100),
    rental: rentalCents / 100,
    total: (rentalCents + Math.round(toNumber(values.mobDemob) * 100)) / 100,
  }
}
