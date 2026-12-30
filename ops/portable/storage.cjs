'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes } = require('node:crypto')
const { setTimeout: wait } = require('node:timers/promises')
const { docker, localEngine } = require('../laptop/recovery-target.cjs')
const { capacity, hash, regular, GiB } = require('../laptop/recovery.cjs')
const { free } = require('../laptop/service.cjs')
const { save } = require('../laptop/backup.cjs')

const project = 'vasu-school-dedicated'
const root = path.resolve(__dirname, '../..')
const services = {
  postgres: ['postgres_data', '/var/lib/postgresql/data', '5432/tcp', '35468'],
  objects: ['object_data', '/data', '8333/tcp', '38368'],
}
const label = 'label=com.docker.compose.project=' + project
const read = file => regular(path.join(root, file))
const template = read('ops/laptop/compose.yaml').toString().replaceAll('\r', '')
const images = [...template.matchAll(/^    image: (\S+@sha256:[0-9a-f]{64})$/gm)].map(m => m[1])
assert.equal(images.length, 2)

function compose(run) {
  assert.match(run, /^[a-f0-9]{32}$/)
  const labels = '    labels:\n      school.dedicated.run: "' + run + '"\n'
  const yaml = template.replace('name: vasu-school-v3', 'name: ' + project)
    .replace(/^    image: /gm, labels + '    image: ')
    .replace(/^  (postgres_data|object_data):\n/gm, '  $1:\n' + labels)
    .replace(/\$\{SCHOOL_V3_PG_PORT:-35466\}/, '35468')
    .replace(/\$\{SCHOOL_V3_S3_PORT:-38366\}/, '38368')
    .replace(/\$\{SCHOOL_V3_SUBNET:-10.252.226.0\/28\}/, '10.252.226.48/28')
  assert.ok(!/tmpfs|external:|driver_opts:|35466|38366|vasu-school-v3/.test(yaml))
  assert.equal(yaml.match(/school\.dedicated\.run:/g)?.length, 4)
  assert.ok(yaml.includes('127.0.0.1:35468:5432') && yaml.includes('127.0.0.1:38368:8333'))
  return yaml
}

function compatible(release) {
  // Windows exports can contain CRLF. Permit that conversion alone for text.
  for (const file of ['web/package.json', 'web/package-lock.json', 'web/next.config.mjs',
    'web/src/migrations/index.ts', 'ops/laptop/compose.yaml', 'ops/laptop/Caddyfile']) {
    const lf = read(file).toString().replaceAll('\r\n', '\n')
    const approved = [hash(lf), hash(lf.replaceAll('\n', '\r\n'))]
    // A verified Windows export of the proxy configuration has LF throughout
    // and a single CRLF on its final line. Reconstruct exactly that variant.
    if (file === 'ops/laptop/Caddyfile' && lf.endsWith('\n')) approved.push(hash(lf.slice(0, -1) + '\r\n'))
    assert.ok(approved.includes(release.resolved[file]), file)
  }
  assert.deepEqual(release.images, images)
  assert.equal(release.packageManager, 'npm@11.19.0')
  assert.deepEqual(release.roles.map(role => role.rolname), ['school_admin', 'school_migrate', 'school_web'])
  assert.ok(Array.isArray(release.grants) && release.grants.length > 0)
  for (const font of release.fonts) {
    const bytes = read('web/src/fonts/' + font.name)
    if (font.name.endsWith('.woff2')) assert.equal(hash(bytes), font.sha256)
    else assert.equal(bytes.toString().replaceAll('\r\n', '\n'),
      Buffer.from(font.base64, 'base64').toString().replaceAll('\r\n', '\n'))
  }
}

function state() {
  const base = process.env.SCHOOL_V3_STATE
  assert.ok(base && path.isAbsolute(base))
  const real = fs.realpathSync(base)
  assert.notEqual(real, path.parse(real).root)
  const rel = path.relative(fs.realpathSync(root), real)
  assert.ok(rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
  if (process.platform === 'linux') {
    const info = fs.statSync(real)
    assert.ok(info.uid === process.getuid() && (info.mode & 0o077) === 0)
    assert.ok(![0x01021994, 0x858458f6].includes(fs.statfsSync(real).type))
  }
  const out = path.join(real, 'dedicated')
  if (fs.existsSync(out)) assert.ok(fs.lstatSync(out).isDirectory())
  return out
}

function engine() {
  assert.match(localEngine(), process.platform === 'win32'
    ? /^npipe:\/\/\/\/\.\/pipe\/(?:dockerDesktopLinuxEngine|docker_engine)$/
    : /^unix:\/\/\/(?:var\/)?run\/docker\.sock$/)
  assert.equal(docker(['info', '--format', '{{.OSType}}']), 'linux')
}

function vacant(call) {
  for (const args of [['ps', '-aq'], ['network', 'ls', '-q'], ['volume', 'ls', '-q']]) {
    assert.equal(call([...args, '--filter', label]), '', 'Existing dedicated project')
  }
  const containers = call(['ps', '-a', '--format', '{{.Names}}']).split(/\r?\n/)
  assert.ok(!containers.some(name => name.startsWith(project + '-')), 'Existing container name')
  const networks = call(['network', 'ls', '--format', '{{.Name}}']).split(/\r?\n/)
  assert.ok(!networks.includes(project + '_default'), 'Existing network name')
  const names = call(['volume', 'ls', '-q']).split(/\r?\n/)
  for (const [volume] of Object.values(services)) {
    assert.ok(!names.includes(project + '_' + volume), 'Existing dedicated volume')
  }
}

async function create(out, source) {
  assert.equal(out, state())
  assert.ok(!fs.existsSync(out), 'Existing state')
  compatible(source.release)
  const required = Math.ceil((source.summary.mediaBytes + source.summary.fileBytes + 4 * source.dump.length) * 1.25) + 2 * GiB
  const space = capacity(path.dirname(out), required)
  for (const port of [35468, 38368, 3467, 3468]) await free(port)
  engine()
  vacant(docker)
  const run = randomBytes(16).toString('hex')
  const config = compose(run)
  const secret = () => randomBytes(32).toString('hex')
  const creds = { run, admin: secret(), db: secret(), migration: secret(), storageID: secret().slice(0, 20),
    storageKey: secret(), maintenance: secret(), payload: secret(), visits: secret(), composeHash: hash(config) }
  fs.mkdirSync(out, { mode: 0o700 })
  save(path.join(out, 'credentials.json'), JSON.stringify(creds))
  if (process.platform === 'linux') {
    const { db, storageID, storageKey, maintenance, payload, visits } = creds
    save(path.join(out, 'application.json'), JSON.stringify({ db, storageID, storageKey, maintenance, payload, visits }))
    fs.mkdirSync(path.join(out, 'runtime'), { mode: 0o700 })
  }
  save(path.join(out, 'compose.yaml'), config)
  save(path.join(out, 'empty.env'), '')
  save(path.join(out, 'Caddyfile'), read('ops/laptop/Caddyfile').toString().replaceAll('3433', '3467').replaceAll('3434', '3468'))
  docker(['compose', '--env-file', path.join(out, 'empty.env'), '-p', project, '-f', path.join(out, 'compose.yaml'),
    'up', '-d', '--wait', '--wait-timeout', '100', '--pull', 'never', '--no-recreate'], undefined, {
    SCHOOL_V3_PG_PASSWORD: creds.admin, SCHOOL_V3_S3_ID: creds.storageID, SCHOOL_V3_S3_KEY: creds.storageKey,
  })
  const ids = inspect(out, true)
  // The Docker disk can be separate from state, including in Docker Desktop.
  const mount = services.postgres[1]
  const disk = args => docker(['exec', ids[0].id, ...args, mount])
  assert.doesNotMatch(disk(['stat', '-f', '-c', '%T']), /tmpfs|ramfs/)
  const kib = Number(disk(['df', '-Pk']).split('\n').at(-1).trim().split(/\s+/)[3])
  assert.ok(kib * 1024 >= required + 20 * GiB, 'Docker volume capacity')
  save(path.join(out, 'containers.json'), JSON.stringify(ids.map(row => row.id)))
  return { creds, space }
}

function validate(containers, volumes, run, healthy) {
  assert.match(run, /^[0-9a-f]{32}$/)
  assert.equal(containers.length, 2)
  assert.equal(volumes.length, 2)
  return Object.entries(services).map(([service, [volume, data, port, mapped]], index) => {
    const c = containers[index], v = volumes[index]
    assert.match(c.Id, /^[a-f0-9]{64}$/)
    assert.equal(c.Name, '/' + project + '-' + service + '-1')
    assert.equal(c.Config.Image, images[index])
    for (const labels of [c.Config.Labels, v.Labels]) {
      assert.equal(labels['com.docker.compose.project'], project)
      assert.equal(labels['school.dedicated.run'], run)
    }
    assert.equal(c.Config.Labels['com.docker.compose.service'], service)
    assert.equal(v.Name, project + '_' + volume)
    assert.equal(v.Driver, 'local')
    assert.equal(Object.keys(v.Options || {}).length, 0)
    assert.equal(c.Mounts.length, 1)
    const [m] = c.Mounts
    assert.ok(m.Type === 'volume' && m.Name === v.Name && m.Destination === data && m.RW)
    assert.ok(!c.HostConfig.PublishAllPorts && !c.HostConfig.Privileged && Object.keys(c.HostConfig.Tmpfs || {}).length === 0)
    assert.equal(c.HostConfig.NetworkMode, project + '_default')
    const binding = [{ HostIp: '127.0.0.1', HostPort: mapped }]
    assert.deepEqual(c.HostConfig.PortBindings, { [port]: binding })
    if (healthy) {
      assert.deepEqual(c.NetworkSettings.Ports[port], binding)
      assert.equal(c.State.Health.Status, 'healthy')
      assert.equal(c.State.Status, 'running')
    }
    assert.ok(['running', 'exited', 'created'].includes(c.State.Status))
    return { id: c.Id, service, status: c.State.Status, volume: v.Name }
  })
}

function inspect(out, healthy = false) {
  assert.equal(out, state())
  engine()
  const creds = JSON.parse(regular(path.join(out, 'credentials.json')))
  assert.equal(hash(regular(path.join(out, 'compose.yaml'))), creds.composeHash)
  const containers = JSON.parse(docker(['inspect', '--type', 'container',
    ...Object.keys(services).map(s => project + '-' + s + '-1')]))
  const volumes = JSON.parse(docker(['volume', 'inspect', ...Object.values(services).map(([v]) => project + '_' + v)]))
  const rows = validate(containers, volumes, creds.run, healthy)
  const ids = rows.map(c => c.id)
  assert.deepEqual(docker(['ps', '-aq', '--no-trunc', '--filter', label]).split(/\s+/).sort(), [...ids].sort())
  const file = path.join(out, 'containers.json')
  if (fs.existsSync(file)) assert.deepEqual(ids, JSON.parse(regular(file)))
  else assert.ok(!fs.existsSync(path.join(out, 'restored.json')))
  return rows
}

async function transition(out, start) {
  const rows = inspect(out)
  if (!start) {
    for (const port of [3467, 3468]) await free(port)
    const running = rows.filter(c => c.status === 'running')
    if (running.length) docker(['stop', '--time', '60', ...running.map(c => c.id)])
    const stopped = inspect(out)
    assert.ok(stopped.every(c => c.status === 'exited'))
    return stopped
  }
  const pending = rows.filter(c => c.status !== 'running')
  for (const c of pending) await free(Number(services[c.service][3]))
  if (pending.length) docker(['start', ...pending.map(c => c.id)])
  for (let attempt = 0; ; attempt++) {
    try { return inspect(out, true) }
    catch (error) {
      if (attempt >= 20) throw error
      await wait(3000)
    }
  }
}

module.exports = { project, create, inspect, transition, compatible, compose, validate, vacant, images, state }
