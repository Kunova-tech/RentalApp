const { createPrivateKey, createPublicKey, randomUUID, sign } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { homedir } = require('node:os')
const path = require('node:path')
const { deviceIdPattern, product, verifyLicense } = require('../electron/license.cjs')

const defaultKeyPath = path.join(homedir(), '.ssh', 'rentalapp-license-private.pem')
const publicKeyPath = path.join(__dirname, '../electron/license-public.pem')

function signingKeyFromPem(pem) {
  const privateKey = createPrivateKey(pem)
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 private key.')
  const matchingPublicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' })
  const appPublicKey = createPublicKey(readFileSync(publicKeyPath)).export({ format: 'der', type: 'spki' })
  if (!matchingPublicKey.equals(appPublicKey)) throw new Error('This private key does not match RentalApp.')
  return privateKey
}

function issueLicense(customer, deviceId, output, keyFile = defaultKeyPath) {
  if (typeof customer !== 'string' || !customer.trim() || customer.trim().length > 200 || !deviceIdPattern.test(deviceId)
    || !output || path.extname(output).toLowerCase() !== '.license') {
    throw new Error('Usage: npm run license:issue -- "Customer name" RNT-... output.license [private-key.pem]')
  }
  const privateKey = signingKeyFromPem(readFileSync(keyFile))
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
  const publicKey = readFileSync(publicKeyPath)
  verifyLicense(document, deviceId, publicKey)
  writeFileSync(output, document, { flag: 'wx' })
  return license
}

module.exports = { defaultKeyPath, issueLicense, signingKeyFromPem }

if (require.main === module) {
  try {
    const args = process.argv.slice(2)
    const input = args[0] === '--json' ? JSON.parse(readFileSync(0, 'utf8')) : args
    const license = issueLicense(...input)
    console.log(`Issued ${license.licenseId} to ${license.customer}: ${path.resolve(input[2])}`)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
