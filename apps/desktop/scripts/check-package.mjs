// Proves the Electron fuses (SECURITY.md T4) on dist/win-unpacked. Run `pnpm package` first, then `pnpm check:package`.
// Windows only. It starts the app, so it is not part of CI. Port 9222 must be free.
// It reads the fuse wire from the exe, then attacks the app. RunAsNode and --inspect also run against the unfused
// dev electron.exe, and the tampering runs only after the untouched copy starts, so each check is able to fail.
// NODE_OPTIONS has no behaviour check: packaged Electron apps already ignore --require, fuse or not.
// It only stops processes it started, by PID: never by name, because other Electron apps may be running.
import { execSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const devElectron = require('electron')
// @electron/asar and @electron/fuses are dependencies of electron-builder, not of this package.
const builderRequire = createRequire(createRequire(require.resolve('electron-builder')).resolve('app-builder-lib'))
const asar = builderRequire('@electron/asar')
const { FuseV1Options, getCurrentFuseWire } = builderRequire('@electron/fuses')
const FUSE_ON = 49 // '1' in the wire (FuseState is not exported)
const FUSE_OFF = 48 // '0'
const pkgDir = join(import.meta.dirname, '../dist/win-unpacked')
const exe = join(pkgDir, 'SocialithOS.exe')

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const up = (port) => fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)
if (!existsSync(exe)) throw new Error(`${exe} not found: run pnpm package first`)
if (await up(9222)) throw new Error('Port 9222 is in use: close the app first')

const tmp = mkdtempSync(join(tmpdir(), 'socialith-check-'))
const marker = join(tmp, 'marker.txt')
// Works in both ESM (the app's main) and CommonJS.
const writeMarker = `process.getBuiltinModule('node:fs').writeFileSync(${JSON.stringify(marker)}, 'pwned')`

async function closeCdp() {
  const { webSocketDebuggerUrl } = await (await fetch('http://127.0.0.1:9222/json/version')).json()
  const ws = new WebSocket(webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
  await wait(1500)
}

// Runs a binary for `ms`, records what happened, then stops it.
async function run(file, args, env = {}, ms = 6000) {
  rmSync(marker, { force: true })
  const child = spawn(file, args, { env: { ...process.env, ...env } })
  let out = ''
  let exited = null
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  child.on('exit', (code) => (exited = code))
  await wait(ms)
  const result = { out, exited, cdp: await up(9222), inspect: await up(9229), marker: existsSync(marker) }
  if (result.cdp) await closeCdp()
  if (child.exitCode === null) execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' })
  await wait(1000)
  return result
}

let failed = 0
function check(name, ok, detail) {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`)
}
const cdpArg = ['--remote-debugging-port=9222']

// Must match electronFuses in electron-builder.yml.
const expectedFuses = {
  RunAsNode: false,
  EnableCookieEncryption: true,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true,
  OnlyLoadAppFromAsar: true,
  GrantFileProtocolExtraPrivileges: false
}

try {
  // The fuse wire as written in the exe. Behaviour checks follow for the fuses that can be observed.
  const wire = await getCurrentFuseWire(exe)
  for (const [name, on] of Object.entries(expectedFuses)) {
    const state = wire[FuseV1Options[name]]
    check(`fuse ${name} ${on ? 'on' : 'off'}`, state === (on ? FUSE_ON : FUSE_OFF), { state })
  }

  let r = await run(devElectron, ['-e', 'console.log("RAN_AS_NODE")'], { ELECTRON_RUN_AS_NODE: '1' }, 3000)
  check('control: dev electron runs as node', r.out.includes('RAN_AS_NODE'), { out: r.out.trim() })
  r = await run(devElectron, ['--inspect=9229', '-e', 'setTimeout(() => {}, 5000)'], { ELECTRON_RUN_AS_NODE: '1' }, 3000)
  check('control: dev electron opens --inspect', r.inspect, {})

  r = await run(exe, cdpArg)
  check('packaged app starts', r.cdp && r.exited === null, { exited: r.exited })
  r = await run(exe, ['-e', 'console.log("RAN_AS_NODE")', ...cdpArg], { ELECTRON_RUN_AS_NODE: '1' })
  check('RunAsNode disabled', !r.out.includes('RAN_AS_NODE') && r.cdp, { cdp: r.cdp })
  r = await run(exe, ['--inspect=9229', ...cdpArg])
  check('--inspect ignored', !r.inspect && r.cdp, { inspect: r.inspect })

  // Tampering runs on a copy. The untouched copy must start first, so "refused" cannot mean "broken copy".
  const copy = join(tmp, 'app')
  const copyExe = join(copy, 'SocialithOS.exe')
  const copyAsar = join(copy, 'resources', 'app.asar')
  cpSync(pkgDir, copy, { recursive: true })
  r = await run(copyExe, cdpArg)
  check('control: untouched copy starts', r.cdp, {})

  const original = readFileSync(copyAsar)
  const flipped = Buffer.from(original)
  const at = flipped.indexOf('ready-to-show')
  flipped[at] ^= 0x20
  writeFileSync(copyAsar, flipped)
  r = await run(copyExe, cdpArg)
  check('flipped byte in app.asar refused', !r.cdp && r.exited !== null, { exited: r.exited, cdp: r.cdp })

  writeFileSync(copyAsar, original)
  const extracted = join(tmp, 'extracted')
  asar.extractAll(copyAsar, extracted)
  const main = join(extracted, 'out', 'main', 'index.js')
  writeFileSync(main, `${writeMarker};\n${readFileSync(main, 'utf8')}`)
  await asar.createPackage(extracted, copyAsar)
  r = await run(copyExe, cdpArg)
  check('repacked app.asar refused', !r.cdp && !r.marker, { exited: r.exited, cdp: r.cdp, marker: r.marker })

  renameSync(copyAsar, `${copyAsar}.off`)
  const loose = join(copy, 'resources', 'app')
  mkdirSync(loose)
  writeFileSync(join(loose, 'package.json'), '{"main":"index.js"}')
  writeFileSync(join(loose, 'index.js'), `${writeMarker}; process.exit(0)`)
  r = await run(copyExe, cdpArg)
  check('loose resources/app not loaded', !r.marker, { exited: r.exited, marker: r.marker })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exitCode = failed ? 1 : 0
