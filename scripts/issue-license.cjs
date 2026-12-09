const { createPrivateKey, randomUUID, sign } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { homedir } = require('node:os')
const path = require('node:path')
const { deviceIdPattern, product, verifyLicense } = require('../electron/license.cjs')

function issueLicense() {
  const [customer, deviceId, output, keyFile] = process.argv.slice(2)
  if (!customer?.trim() || customer.trim().length > 200 || !deviceIdPattern.test(deviceId)
    || !output || path.extname(output).toLowerCase() !== '.license') {
    throw new Error('Usage: npm run license:issue -- "Customer name" RNT-... output.license [private-key.pem]')
  }
  const privateKey = createPrivateKey(readFileSync(keyFile
    || path.join(homedir(), '.ssh', 'rentalapp-license-private.pem')))
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 private key.')
  const license = {
    version: 1,
    licenseId: randomUUID(),
    product,
    type: 'lifetime',
    customer: customer.trim(),
    deviceId,
    issuedAt: new Date().toISOString(),
  }
  const payload = Buffer.from(JSON.stringify(license), 'utf8')
  const document = JSON.stringify({
    payload: payload.toString('base64url'),
    signature: sign(null, payload, privateKey).toString('base64url'),
  }, null, 2) + '\n'
  const publicKey = readFileSync(path.join(__dirname, '../electron/license-public.pem'))
  verifyLicense(document, deviceId, publicKey)
  writeFileSync(output, document, { flag: 'wx' })
  console.log(`Issued ${license.licenseId} to ${license.customer}: ${path.resolve(output)}`)
}

try {
  issueLicense()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
