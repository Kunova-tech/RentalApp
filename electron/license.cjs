const { execFile } = require('node:child_process')
const { createHash, verify } = require('node:crypto')
const { open, readFile } = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')

const product = 'com.rentalapp.desktop'
const deviceIdPattern = /^RNT(?:-[0-9A-F]{8}){4}$/
const maxLicenseBytes = 16 * 1024
const publicKeyPath = path.join(__dirname, 'license-public.pem')

function deviceIdFromUuid(value) {
  const uuid = value.trim().toLowerCase()
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid)
    || uuid === '00000000-0000-0000-0000-000000000000'
    || uuid === 'ffffffff-ffff-ffff-ffff-ffffffffffff') {
    throw new Error('Windows did not provide a usable device UUID.')
  }
  const fingerprint = createHash('sha256').update(`${product}:win32:${uuid}`)
    .digest('hex').slice(0, 32).toUpperCase()
  return `RNT-${fingerprint.match(/.{8}/g).join('-')}`
}

async function getWindowsDeviceId() {
  try {
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows',
      'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const { stdout } = await promisify(execFile)(powershell, [
      '-NoProfile', '-NonInteractive', '-Command',
      '(Get-CimInstance -ClassName Win32_ComputerSystemProduct -ErrorAction Stop).UUID',
    ], { windowsHide: true, timeout: 10000, maxBuffer: 4096 })
    return deviceIdFromUuid(stdout)
  } catch (error) {
    throw new Error('RentalApp could not read a valid Windows device ID. Contact support.', { cause: error })
  }
}

function verifyLicense(document, deviceId, publicKey) {
  let envelope
  try {
    envelope = JSON.parse(document)
  } catch {
    throw new Error('This file is not a valid RentalApp license.')
  }
  if (typeof envelope?.payload !== 'string' || !/^[A-Za-z0-9_-]+$/.test(envelope.payload)
    || typeof envelope.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(envelope.signature)) {
    throw new Error('This file is not a valid RentalApp license.')
  }
  const payload = Buffer.from(envelope.payload, 'base64url')
  if (!verify(null, payload, publicKey, Buffer.from(envelope.signature, 'base64url'))) {
    throw new Error('The license signature is invalid.')
  }
  let license
  try {
    license = JSON.parse(payload.toString('utf8'))
  } catch {
    throw new Error('The signed license data is invalid.')
  }
  if (license?.version !== 1 || license.product !== product || license.type !== 'lifetime'
    || !deviceIdPattern.test(license.deviceId)) {
    throw new Error('This license is not supported by RentalApp.')
  }
  if (license.deviceId !== deviceId) {
    throw new Error('This license is registered to a different device.')
  }
  return license
}

async function readVerifiedLicense(file, deviceId) {
  const handle = await open(file, 'r')
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > maxLicenseBytes) throw new Error('Select a valid RentalApp license file.')
    const buffer = Buffer.alloc(maxLicenseBytes + 1)
    const { bytesRead } = await handle.read(buffer)
    if (bytesRead > maxLicenseBytes) throw new Error('The license file is too large.')
    const document = buffer.subarray(0, bytesRead)
    verifyLicense(document.toString('utf8'), deviceId, await readFile(publicKeyPath))
    return document
  } finally {
    await handle.close()
  }
}

module.exports = { deviceIdFromUuid, deviceIdPattern, getWindowsDeviceId, product, readVerifiedLicense, verifyLicense }
