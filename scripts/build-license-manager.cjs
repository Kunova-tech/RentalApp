const { appendFile } = require('node:fs/promises')
const path = require('node:path')
const { Arch, Platform, build } = require('electron-builder')
const { version } = require('../license-manager/package.json')
const { version: electronVersion } = require('electron/package.json')

async function buildLicenseManager() {
  const projectDir = path.resolve(__dirname, '../license-manager')
  const output = path.resolve(__dirname, '../desktop-release/license-manager')
  const artifacts = await build({
    projectDir,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
    config: {
      appId: 'com.rentalapp.licensemanager',
      productName: 'RentalApp License Manager',
      electronVersion,
      directories: { output },
      files: ['main.cjs', 'preload.cjs', 'index.html', 'style.css', 'renderer.js', 'package.json'],
      extraResources: [
        { from: '../scripts/issue-license.cjs', to: 'scripts/issue-license.cjs' },
        { from: '../electron/license.cjs', to: 'electron/license.cjs' },
        { from: '../electron/license-public.pem', to: 'electron/license-public.pem' },
      ],
      win: { icon: '../build/icon.ico' },
      nsis: { oneClick: false, createDesktopShortcut: true },
    },
  })
  const installers = artifacts.filter((file) => path.extname(file) === '.exe')
  if (installers.length === 0) throw new Error('No Windows installer was generated.')
  const entry = { version, builtAt: new Date().toISOString(), installers: installers.map((file) => path.relative(output, file)) }
  await appendFile(path.join(output, 'build-history.jsonl'), JSON.stringify(entry) + '\n', 'utf8')
}

buildLicenseManager().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
