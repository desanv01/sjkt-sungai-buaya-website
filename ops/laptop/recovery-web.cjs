'use strict'

// Rebuild and run a private Linux rehearsal in the foreground of its own service unit.
// Always use the disposable restore, never the Windows supervisor or live credentials.
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const assert = require('node:assert/strict')
const { guardedConfig } = require('./guard.cjs')
const { hash, regular } = require('./recovery.cjs')
const { isolation } = require('./recovery-target.cjs')

function drillEnv(dir, credentials, annex) {
  assert.match(annex, /^[a-f0-9]{64}$/)
  for (const k of ['db', 'storageKey', 'maintenance', 'payload', 'visits']) assert.match(credentials[k], /^[a-f0-9]{64}$/)
  assert.match(credentials.storageID, /^[a-f0-9]{20}$/)
  return {
    PATH: process.env.PATH, HOME: dir, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
    SCHOOL_CMS_ORIGIN: 'http://127.0.0.1:3467', SCHOOL_V3_FAMILY: 'true', SCHOOL_CMS_ENABLED: 'true',
    SCHOOL_CMS_SCHEMA_PUSH: 'false', SCHOOL_CMS_LOCAL_OWNER_SETUP: 'false', SCHOOL_DIRECT_UPLOADS: 'false',
    SCHOOL_STAFF_GOOGLE_ENABLED: 'false', SCHOOL_PUBLIC_INDEXING: 'false', SCHOOL_PUBLICATION_SCHEDULING: 'false',
    NEXT_PUBLIC_SCHOOL_ARTWORK: 'true', NEXT_PUBLIC_SCHOOL_VISITS: 'true', SCHOOL_VISITS_MODE: 'test',
    SCHOOL_VISITS_START_AT: '2026-12-26T16:00:00Z', SCHOOL_VISITS_SECRET: credentials.visits,
    SCHOOL_PILOT_MAINTENANCE_SECRET: credentials.maintenance, PAYLOAD_SECRET: credentials.payload,
    DATABASE_URL: 'postgresql://school_web:' + credentials.db + '@127.0.0.1:35468/school_v3',
    S3_ENDPOINT: 'http://127.0.0.1:38368', S3_REGION: 'us-east-1', S3_BUCKET: 'school-v3-private',
    SCHOOL_PENDING_UPLOAD_BUCKET: 'school-v3-pending', S3_ACCESS_KEY_ID: credentials.storageID,
    S3_SECRET_ACCESS_KEY: credentials.storageKey, SCHOOL_RELEASE_APPROVED_ANNEX_SHA256: annex,
    SCHOOL_PUBLISHED_ARCHIVE_DIR: path.join(dir, 'content/archive'),
    SCHOOL_PUBLISHED_ARTWORK_FILE: path.join(dir, 'content/artwork/bound-public-projection.json'),
  }
}

async function free(port) {
  await new Promise((resolve, reject) => {
    const server = require('node:net').createServer()
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => server.close(resolve))
  })
}

async function main() {
  const action = process.argv[2]
  assert.ok(['build', 'serve'].includes(action))
  assert.equal(process.platform, 'linux')
  assert.equal(process.version, 'v24.24.0')
  const web = path.resolve(__dirname, '../../web')
  assert.ok(!fs.readdirSync(web).some(name => /^\.env($|\.)/.test(name)))
  assert.ok(path.isAbsolute(process.env.SCHOOL_V3_STATE))
  const dir = fs.realpathSync(path.join(process.env.SCHOOL_V3_STATE, 'phase5-recovery'))
  const proof = JSON.parse(regular(path.join(dir, 'restored.json')))
  assert.equal(proof.project, 'vasu-school-phase5-restore')
  const env = drillEnv(dir, JSON.parse(regular(path.join(dir, 'test.json'))), process.env.SCHOOL_RELEASE_APPROVED_ANNEX_SHA256)
  const next = path.join(web, 'node_modules/next/dist/bin/next')
  isolation(dir)
  if (action === 'build') {
    const build = spawnSync(process.execPath, [next, 'build', '--webpack'], { env, cwd: web, stdio: 'inherit' })
    assert.equal(build.status, 0)
    fs.copyFileSync(path.join(web, 'src/migrations/index.ts'), path.join(web, '.next/school-migrations.ts'))
    return
  }
  const binary = process.env.SCHOOL_DRILL_CADDY
  assert.ok(path.isAbsolute(binary))
  assert.equal(hash(regular(binary)), process.env.SCHOOL_DRILL_CADDY_SHA256)
  const token = randomBytes(32).toString('hex')
  const template = regular(path.join(__dirname, 'Caddyfile')).toString().replaceAll('3433', '3467').replaceAll('3434', '3468')
  const config = guardedConfig(template, 3467, 3468, token)
  await Promise.all([free(3467), free(3468)])
  const app = spawn(process.execPath, ['--require', path.join(__dirname, 'drain.cjs'), '--require', __filename, next,
    'start', '--hostname', '127.0.0.1', '--port', '3468'], {
    cwd: web, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: { ...env, SCHOOL_DRILL_IPC: '1', SCHOOL_PROXY_PORT: '3468', SCHOOL_PROXY_TOKEN: token },
  })
  let stopping = false, proxy
  const stop = code => {
    if (stopping) return
    stopping = true
    process.exitCode = code
    proxy?.kill('SIGTERM')
    app.kill('SIGTERM')
  }
  process.once('SIGINT', () => stop(0))
  process.once('SIGTERM', () => stop(0))
  app.once('exit', () => stop(1))
  app.once('error', () => stop(1))
  const timer = setTimeout(() => stop(1), 60000).unref()
  app.once('message', async message => {
    try {
      assert.equal(message, 'school-drill-listening')
      const response = await fetch('http://127.0.0.1:3468/', { method: 'HEAD', redirect: 'manual',
        headers: { 'X-School-Proxy': token }, signal: AbortSignal.timeout(30000) })
      assert.ok(response.status >= 200 && response.status < 400)
      if (stopping) return
      clearTimeout(timer)
      proxy = spawn(binary, ['run', '--config', '-', '--adapter', 'caddyfile'], {
        cwd: dir, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME: dir },
      })
      proxy.once('exit', () => stop(1))
      proxy.once('error', () => stop(1))
      proxy.stdin.on('error', () => stop(1))
      proxy.stdin.end(config)
    } catch { stop(1) }
  })
}

module.exports = { drillEnv }
if (require.main === module) {
  main().catch(error => {
    console.error('Linux rehearsal blocked', error.code || error.name)
    process.exitCode = 1
  })
} else if (process.send && process.env.SCHOOL_DRILL_IPC === '1') {
  // Only the newly spawned guarded HTTP server can signal ownership to this parent.
  delete process.env.SCHOOL_DRILL_IPC
  const server = require('node:http').Server.prototype
  const listen = server.listen
  server.listen = function (...args) {
    this.once('listening', () => {
      const address = this.address()
      if (this.emit && address?.port === 3468 && address.address === '127.0.0.1') {
        server.listen = listen
        process.send('school-drill-listening')
      }
    })
    return listen.apply(this, args)
  }
}
