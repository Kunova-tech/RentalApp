const assert = require('node:assert/strict')
const { generateKeyPairSync, sign } = require('node:crypto')
const { test } = require('node:test')
const { deviceIdFromUuid, product, verifyLicense } = require('../electron/license.cjs')

const uuid = '8E37BD4C-D659-4DF2-AB77-7FCE94F901B1'
const device = deviceIdFromUuid(uuid)
const otherDevice = deviceIdFromUuid('8E37BD4C-D659-4DF2-AB77-7FCE94F901B2')
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const license = { version: 1, product, type: 'lifetime', deviceId: device }
const payload = Buffer.from(JSON.stringify(license))
const envelope = { payload: payload.toString('base64url'), signature: sign(null, payload, privateKey).toString('base64url') }

test('Windows device IDs are stable and distinguish devices', () => {
  assert.equal(deviceIdFromUuid(` ${uuid.toLowerCase()}\r\n`), device)
  assert.notEqual(device, otherDevice)
  assert.throws(() => deviceIdFromUuid('00000000-0000-0000-0000-000000000000'), /usable/)
  assert.throws(() => deviceIdFromUuid('ffffffff-ffff-ffff-ffff-ffffffffffff'), /usable/)
})

test('a signed license works only on its issued device', () => {
  assert.deepEqual(verifyLicense(JSON.stringify(envelope), device, publicKey), license)
  assert.throws(() => verifyLicense(JSON.stringify(envelope), otherDevice, publicKey), /different device/)
})

test('changing the device ID in a signed license invalidates its signature', () => {
  const modified = { ...envelope, payload: Buffer.from(JSON.stringify({ ...license, deviceId: otherDevice })).toString('base64url') }
  assert.throws(() => verifyLicense(JSON.stringify(modified), otherDevice, publicKey), /signature is invalid/)
  assert.throws(() => verifyLicense('{', device, publicKey), /not a valid RentalApp license/)
})
