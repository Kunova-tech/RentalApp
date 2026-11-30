export function formatProcessNumber(number) {
  return number == null ? '' : `P-${String(number).padStart(5, '0')}`
}
