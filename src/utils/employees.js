export function employeeErrors(values, { editing = false, superAdmin = false } = {}) {
  const errors = {}
  if (!values.name.trim()) errors.name = 'employee.error.nameRequired'
  else if (values.name.trim().length > 120) errors.name = 'employee.error.nameLength'
  if (!values.username.trim()) errors.username = 'employee.error.usernameRequired'
  else if (!/^[a-zA-Z0-9][a-zA-Z0-9._@+-]{2,79}$/.test(values.username.trim())) errors.username = 'employee.error.usernameFormat'
  if (!editing && !values.password) errors.password = 'employee.error.passwordRequired'
  else if (values.password && (values.password.length < 10 || values.password.length > 128)) errors.password = 'employee.error.passwordLength'
  if ((!editing || values.password) && !values.confirm) errors.confirm = 'employee.error.confirmRequired'
  else if (values.confirm !== values.password) errors.confirm = 'employee.passwordMismatch'
  if (superAdmin && values.password && !values.currentPassword) errors.currentPassword = 'employee.error.currentPasswordRequired'
  else if (superAdmin && values.currentPassword.length > 128) errors.currentPassword = 'employee.error.currentPasswordLength'
  return errors
}
