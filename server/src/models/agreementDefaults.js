// Defaults describe the reusable form, never a customer's filled-in agreement.
export function agreementDefaults(snapshot) {
  const header = Object.fromEntries(
    ['name', 'number', 'sst', 'address', 'phone', 'email', 'title', 'terms', 'hirerSignatureHeading', 'ownerSignatureHeading']
      .filter((key) => typeof snapshot.header[key] === 'string')
      .map((key) => [key, snapshot.header[key]]),
  )
  const template = snapshot.template.map((section) => ({
    id: String(section.id ?? ''), title: String(section.title ?? ''), place: String(section.place ?? ''),
    fields: section.fields.map((field) => ({
      id: String(field.id ?? ''), label: String(field.label ?? ''), type: String(field.type ?? 'text'),
      ...(Number.isInteger(field.lines) ? { lines: field.lines } : {}),
    })),
  }))
  return { header, template }
}
