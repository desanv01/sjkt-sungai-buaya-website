'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { allowed, describe, verify } = require('./package.cjs')
const { project, compose, vacant, validate, compatible, images } = require('./storage.cjs')
const { hash } = require('../laptop/recovery.cjs')
const { inputs } = require('./server.cjs')
const run = 'c'.repeat(32)
const root = path.resolve(__dirname, '../..')
const read = name => fs.readFileSync(path.join(root, name))

test('only committed application sources, exact fonts and deployment templates are eligible', () => {
  for (const name of ['web/src/app/(site)/[page]/page.tsx', 'web/package-lock.json',
    'web/src/fonts/manrope.woff2', 'ops/portable/server.env.example', 'ops/portable/school-data.service']) {
    assert.ok(allowed(name))
  }
  for (const name of ['.env', 'web/.env.example', 'web/src/../../private/data.ts', 'web/src/.git/file.ts',
    '/web/package.json', 'web/src//a.ts', 'web/src/a\\b.ts', 'web/src/uploads/file.jpg', 'web/src/private/secret.js',
    'web/src/backups/site.ts', 'web/src/cms/real-video.mp4', 'web/src/fonts/private.woff2',
    'web/.next/server.js', 'web/node_modules/module/index.ts', 'ops/portable/server.env', 'ops/laptop/backups/secrets.json',
    'ops/laptop/recovery-keys/abc.key', 'ops/portable/restored.json', 'ops/portable/personal.env.example']) {
    assert.equal(allowed(name), false, name)
  }
})

function bundle() {
  const files = new Map()
  for (const dir of ['ops/portable', 'ops/laptop']) {
    for (const entry of fs.readdirSync(path.join(root, dir))) {
      const file = dir + '/' + entry
      if (allowed(file)) files.set(file, read(file))
    }
  }
  for (const file of ['web/package.json', 'web/package-lock.json', 'web/next.config.mjs', 'web/src/migrations/index.ts',
    'web/src/app/(public)/page.tsx', 'web/src/app/(staff)/staff/page.tsx']) {
    files.set(file, read(file))
  }
  return files
}

test('deterministic source manifest pins revision, runtime, both images and file hashes', () => {
  const files = bundle()
  const rev = '1'.repeat(40)
  const manifest = describe(rev, files)
  assert.deepEqual(manifest, describe(rev, new Map([...files].reverse())))
  assert.deepEqual(manifest.images, images)
  assert.equal(manifest.node, '24.24.0')
  assert.equal(manifest.records.find(r => r.file === 'web/package-lock.json').sha256, hash(read('web/package-lock.json')))
  assert.throws(() => describe('HEAD', files))
  files.delete('ops/portable/school-data.service')
  assert.throws(() => describe(rev, files))
})

test('verify independently trusted manifest bytes and reject substitutions or extra files', t => {
  const dir = path.resolve('mock-transfer')
  const files = bundle()
  const revision = '2'.repeat(40)
  const bytes = Buffer.from(JSON.stringify(describe(revision, files)))
  const digest = hash(bytes)
  const count = files.size
  files.set('MANIFEST.json', bytes)
  const relative = file => path.relative(dir, file).split(path.sep).join('/')
  t.mock.method(fs, 'lstatSync', file => ({
    isDirectory: () => file === dir, isFile: () => files.has(relative(file)),
  }))
  t.mock.method(fs, 'readFileSync', file => files.get(relative(file)))
  t.mock.method(fs, 'readdirSync', file => {
    const prefix = file === dir ? '' : relative(file) + '/'
    const names = new Set([...files.keys()].filter(name => name.startsWith(prefix))
      .map(name => name.slice(prefix.length).split('/')[0]))
    return [...names].map(name => ({ name, isDirectory: () => !files.has(prefix + name),
      isFile: () => files.has(prefix + name) }))
  })
  assert.deepEqual(verify(dir, digest), { revision, files: count, sha256: digest })
  assert.throws(() => verify(dir, hash('swapped manifest')))
  files.set('web/.env', Buffer.from('private'))
  assert.throws(() => verify(dir, digest))
  files.delete('web/.env')
  files.set('ops/portable/server.cjs', Buffer.from('substitution'))
  assert.throws(() => verify(dir, digest))
  files.delete('ops/portable/server.cjs')
  assert.throws(() => verify(dir, digest))
})

test('persistent project has exact images, loopback rehearsal ports and two named volumes', () => {
  const yaml = compose(run)
  assert.doesNotMatch(yaml, /tmpfs|external:|driver_opts|35466|38366|vasu-school-v3|phase5-restore/)
  assert.match(yaml, /^name: vasu-school-dedicated/)
  assert.match(yaml, /postgres_data:\/var\/lib\/postgresql\/data/)
  assert.match(yaml, /object_data:\/data/)
  assert.match(yaml, /subnet: 10\.252\.226\.48\/28/)
  assert.match(yaml, /127\.0\.0\.1:35468:5432/)
  assert.match(yaml, /127\.0\.0\.1:38368:8333/)
  for (const image of images) assert.ok(yaml.includes(image))
  assert.equal(yaml.match(/school\.dedicated\.run:/g).length, 4)
  assert.throws(() => compose('inject'))
})

test('refuse occupied projects, networks and even unlabelled leftover volume names', () => {
  vacant(() => '')
  const occupied = ['ID', 'ID', 'ID', project + '-postgres-1', project + '_default', project + '_object_data']
  for (const [index, name] of occupied.entries()) {
    let i = 0
    assert.throws(() => vacant(() => i++ === index ? name : ''))
  }
  assert.throws(() => inputs('../snapshot-1796000000000'))
})

function fixture() {
  const containers = [], volumes = []
  for (const [service, name, target, port, mapped] of [
    ['postgres', 'postgres_data', '/var/lib/postgresql/data', '5432/tcp', '35468'],
    ['objects', 'object_data', '/data', '8333/tcp', '38368'],
  ]) {
    const labels = { 'com.docker.compose.project': project, 'school.dedicated.run': run }
    const volume = project + '_' + name
    volumes.push({ Name: volume, Driver: 'local', Labels: { ...labels }, Options: null })
    const ports = { [port]: [{ HostIp: '127.0.0.1', HostPort: mapped }] }
    containers.push({
      Id: hash(service), Name: '/' + project + '-' + service + '-1',
      Config: { Image: images[containers.length], Labels: { ...labels, 'com.docker.compose.service': service } },
      Mounts: [{ Type: 'volume', Name: volume, Destination: target, RW: true }],
      HostConfig: { NetworkMode: project + '_default', PortBindings: ports },
      NetworkSettings: { Ports: structuredClone(ports) },
      State: { Status: 'running', Health: { Status: 'healthy' } },
    })
  }
  return { containers, volumes }
}

test('validate identities on both sides of the mount before acting on container IDs', () => {
  const { containers, volumes } = fixture()
  assert.equal(validate(containers, volumes, run, true).length, 2)
  for (const mutate of [
    c => { c.Config.Image = 'postgres:latest' },
    c => { c.Config.Labels['school.dedicated.run'] = 'a'.repeat(32) },
    c => { c.HostConfig.PortBindings['5432/tcp'][0].HostIp = '0.0.0.0' },
    c => { c.HostConfig.NetworkMode = 'host' },
    c => { c.HostConfig.Tmpfs = { '/var/lib/postgresql/data': '' } },
    c => { c.HostConfig.Privileged = true },
    c => { c.Mounts[0].Name = 'live' },
    c => { c.Mounts[0].Type = 'tmpfs' },
    c => { c.Mounts[0].RW = false },
    c => { c.Mounts.push({}) },
    (c, v) => { v.Driver = 'network' },
    (c, v) => { v.Options = { type: 'tmpfs' } },
    (c, v) => { v.Labels['school.dedicated.run'] = 'b'.repeat(32) },
  ]) {
    const sample = fixture()
    mutate(sample.containers[0], sample.volumes[0])
    assert.throws(() => validate(sample.containers, sample.volumes, run, false))
  }
  containers[0].State.Status = 'exited'
  containers[0].NetworkSettings.Ports = {}
  assert.equal(validate(containers, volumes, run, false)[0].status, 'exited')
  assert.throws(() => validate(containers, volumes, run, true))
})

test('match the authenticated release across native rebuilds and reject source drift', () => {
  const files = ['web/package.json', 'web/package-lock.json', 'web/next.config.mjs',
    'web/src/migrations/index.ts', 'ops/laptop/compose.yaml', 'ops/laptop/Caddyfile']
  const resolved = Object.fromEntries(files.map(name => [name, hash(read(name).toString().replace(/\r?\n/g, '\r\n'))]))
  const fonts = fs.readdirSync(path.join(root, 'web/src/fonts')).map(name => {
    const bytes = read('web/src/fonts/' + name)
    return { name, base64: bytes.toString('base64'), sha256: hash(bytes) }
  })
  const roles = ['school_admin', 'school_migrate', 'school_web'].map(rolname => ({ rolname }))
  const release = { packageManager: 'npm@11.19.0', resolved, fonts, images, build: 'another-machine',
    roles, grants: [{ table_name: 'school_content', privilege_type: 'SELECT' }] }
  compatible(release)
  const proxy = 'ops/laptop/Caddyfile'
  const original = read(proxy).toString().replaceAll('\r\n', '\n')
  const fromWindows = original.replace(/\n$/, '\r\n')
  const withProxy = bytes => ({ ...release, resolved: { ...resolved, [proxy]: hash(bytes) } })
  compatible(withProxy(fromWindows))
  assert.throws(() => compatible(withProxy(fromWindows.replace('3433', '3456'))))
  assert.throws(() => compatible(withProxy(original.replace('\n', '\r\n'))))
  assert.throws(() => compatible({ ...release, images: [] }))
  assert.throws(() => compatible({ ...release, grants: [] }))
  assert.throws(() => compatible({ ...release, roles: [] }))
  assert.throws(() => compatible({ ...release, resolved: { ...resolved, 'web/package-lock.json': hash('other') } }))
})

test('systemd orders Docker and persistent storage before the unprivileged guarded supervisor', () => {
  const data = read('ops/portable/school-data.service').toString()
  const web = read('ops/portable/school-server.service').toString()
  assert.match(data, /Requires=docker\.service/)
  assert.match(data, /ExecStart=.*server\.cjs start/)
  assert.match(data, /ExecStop=.*server\.cjs stop/)
  assert.match(web, /After=school-data\.service/)
  assert.match(web, /User=school/)
  assert.match(web, /ExecStart=.*server\.cjs run/)
  assert.match(web, /Restart=on-failure/)
  assert.match(web, /InaccessiblePaths=.*docker\.sock.*credentials\.json/)
  assert.doesNotMatch(data + web, /down|prune|--volumes|\binit\b|tmpfs/)
})
