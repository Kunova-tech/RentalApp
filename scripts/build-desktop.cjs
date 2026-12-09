const { appendFile } = require('node:fs/promises')
const path = require('node:path')
const { Arch, Platform, build } = require('electron-builder')
const packageJson = require('../package.json')

async function buildDesktop() {
  const projectDir = path.resolve(__dirname, '..')
  const outputDir = path.join(projectDir, packageJson.build.directories.output)
  const artifacts = await build({
    projectDir,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
  })
  const installers = artifacts.filter((file) => path.extname(file) === '.exe')
  if (installers.length === 0) throw new Error('No Windows installer was generated.')

  const entry = {
    version: packageJson.version,
    builtAt: new Date().toISOString(),
    installers: installers.map((file) => path.relative(outputDir, file)),
  }
  const historyFile = path.join(outputDir, 'build-history.jsonl')
  await appendFile(historyFile, JSON.stringify(entry) + '\n', 'utf8')
  console.log(`Recorded version ${entry.version} in ${historyFile}`)
}

buildDesktop().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
