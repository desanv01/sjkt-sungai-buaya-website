'use strict'

// Loopback-only, single-writer deployment. No migration, publishing or DNS actions.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { regular, hash, verify, snapshotId, capacity, GiB } = require('../laptop/recovery.cjs')
const { initDedicated } = require('../laptop/recovery-target.cjs')
const { copyVerified, locations, readJson, policyName, destination } = require('../laptop/backup.cjs')
const { drillEnv } = require('../laptop/recovery-web.cjs')
const { service, free, supervisorState } = require('../laptop/service.cjs')
const readiness = require('../laptop/readiness.cjs')
const { project, compatible, inspect, transition, state } = require('./storage.cjs')
const web = path.resolve(__dirname, '../../web')
const load = file => JSON.parse(regular(file))

function inputs(id) {
  assert.match(id, snapshotId)
  const { SCHOOL_BACKUP_DIR: backups, SCHOOL_KEYS_DIR: keys } = process.env
  assert.ok(backups && keys && path.isAbsolute(backups) && path.isAbsolute(keys))
  assert.notEqual(fs.realpathSync(backups), fs.realpathSync(keys))
  return [path.join(backups, id), path.join(keys, id + '.key'), id]
}

function copy(id) {
  assert.match(id, snapshotId)
  const src = path.dirname(state())
  const target = readJson(path.join(src, policyName))?.destination
  const { dir, key } = locations(src, id)
  const source = verify(dir, key, id, true)
  const device = destination(src, target)
  capacity(device, source.summary.fileBytes + source.summary.mediaBytes + source.dump.length + GiB)
  const copied = copyVerified(src, target, id)
  const readback = verify(path.join(destination(src, target), id), key, id, true)
  assert.deepEqual(readback.summary, source.summary)
  return { id, copied, authenticatedReadback: true }
}

async function check(settings) {
  require('./artwork.cjs').check(path.join(settings.web, 'public'))
  readiness.archive(settings)
  await readiness.database(settings)
  await readiness.buckets(settings)
}

function profile(out) {
  const proof = load(path.join(out, 'restored.json'))
  assert.equal(proof.project, project)
  assert.match(proof.id, snapshotId)
  assert.match(proof.release, /^[a-f0-9]{64}$/)
  const config = path.join(out, 'Caddyfile')
  const expected = regular(path.resolve(__dirname, '../laptop/Caddyfile')).toString()
    .replaceAll('3433', '3467').replaceAll('3434', '3468')
  assert.equal(regular(config).toString().replaceAll('\r\n', '\n'), expected.replaceAll('\r\n', '\n'))
  const linux = process.platform === 'linux'
  const creds = load(path.join(out, linux ? 'application.json' : 'credentials.json'))
  const env = drillEnv(out, creds, process.env.SCHOOL_RELEASE_APPROVED_ANNEX_SHA256)
  const src = linux ? path.join(out, 'runtime') : out
  const runtime = linux ? '/run/school-server' : out
  return { node: process.execPath, web, env, src, runtime, front: 3467, back: 3468, config, guardProxy: true,
    proxy: process.env.SCHOOL_DRILL_CADDY, proxyDigest: process.env.SCHOOL_DRILL_CADDY_SHA256, check }
}

async function build(settings) {
  assert.ok(!await supervisorState(settings))
  for (const port of [3467, 3468]) await free(port)
  capacity(web, 2 * GiB)
  await check(settings)
  const next = path.join(web, 'node_modules/next/dist/bin/next')
  const child = spawnSync(process.execPath, [next, 'build', '--webpack'], { cwd: web, env: settings.env, stdio: 'inherit' })
  assert.equal(child.status, 0)
  fs.copyFileSync(path.join(web, 'src/migrations/index.ts'), path.join(web, '.next/school-migrations.ts'))
  return { build: regular(path.join(web, '.next/BUILD_ID')).toString().trim() }
}

async function main([action, id, ...extra]) {
  assert.equal(extra.length, 0)
  assert.ok(['linux', 'win32'].includes(process.platform))
  assert.equal(process.version, 'v24.24.0')
  if (action === 'copy') return copy(id)
  if (action === 'verify') {
    const source = verify(...inputs(id), true)
    compatible(source.release)
    return source.summary
  }
  const out = state()
  if (action === 'init') return initDedicated(out, ...inputs(id))
  assert.equal(id, undefined)
  if (action === 'inspect') return inspect(out)
  if (action === 'stop') {
    if (fs.existsSync(path.join(out, 'restored.json'))) assert.ok(!await supervisorState(profile(out)))
    return transition(out, false)
  }
  const settings = profile(out)
  if (action === 'start') return transition(out, true)
  if (action === 'shutdown') return service(settings, 'stop')
  if (action === 'status') return service(settings, 'status')
  if (action === 'health') return service(settings, 'health')
  assert.ok(!fs.readdirSync(web).some(name => /^\.env($|\.)/.test(name)))
  if (action === 'build') {
    inspect(out, true)
    return build(settings)
  }
  assert.equal(action, 'run')
  // systemd starts the independently validated data unit first. The web unit
  // needs neither the Docker socket nor backup keys to run.
  if (process.platform === 'win32') inspect(out, true)
  assert.ok(path.isAbsolute(settings.proxy))
  assert.match(settings.proxyDigest, /^[a-f0-9]{64}$/)
  assert.equal(hash(regular(settings.proxy)), settings.proxyDigest)
  await check(settings)
  return service(settings, 'run')
}

module.exports = { main, profile, inputs }

if (require.main === module) main(process.argv.slice(2)).then(result => {
  if (result !== undefined) console.log(JSON.stringify(result))
}).catch(error => {
  // Never print command output, assertion values, paths, role rows or secrets.
  console.error('Dedicated operation blocked', error.code || error.name)
  process.exitCode = 1
})
