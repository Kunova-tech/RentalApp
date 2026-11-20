// The UNIQUE indexes enforce identifier ownership even for concurrent requests and deleted machines.
export function machineConflict(error) {
  if (error.code !== 'ER_DUP_ENTRY') return null
  const field = String(error.sqlMessage || error.message).includes('machines_tes_no') ? 'tesNo' : 'unitNo'
  return { error: 'Machine identifier is already in use.', fields: { [field]: { key: `machineError.${field}Conflict` } } }
}
