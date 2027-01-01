'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const { ports, host, verifyListeners, weedArgs, postgresConf } = require('./profile.cjs')

test('the runtime inventory binds paths and bytes, and refuses a link', t => {
  const fs = require('node:fs')
  const { inventory } = require('./profile.cjs')
  const root = require('node:path').resolve('synthetic-runtime')
  let name = 'fixture.dll', data = 'A', link = false
  t.mock.method(fs, 'readdirSync', () => [{ name, isDirectory: () => false, isFile: () => !link }])
  t.mock.method(fs, 'realpathSync', file => file)
  t.mock.method(fs, 'openSync', () => { let offset = 0; return { next() { return offset++ } } })
  t.mock.method(fs, 'closeSync', () => {})
  t.mock.method(fs, 'readSync', (fd, buffer) => fd.next() ? 0 : buffer.write(data))
  const original = inventory(root)
  data = 'B'
  assert.notEqual(inventory(root).sha256, original.sha256)
  data = 'A'
  name = 'fixture.ini'
  assert.notEqual(inventory(root).sha256, original.sha256)
  link = true
  assert.throws(() => inventory(root), /Unexpected link/)
})

test('the isolated profile does not overlap the pilot or rehearsal', () => {
  const known = [3433, 3434, 35466, 38366, 3467, 3468, 35468, 38368]
  const assigned = Object.values(ports)
  assert.equal(new Set(assigned).size, assigned.length)
  for (const port of assigned) assert.ok(!known.includes(port) && port > 1024 && port <= 65535)
  assert.equal(ports.postgres, 35473)
  assert.equal(ports.s3, 38373)
})

test('listener proof requires exact PID, IPv4 loopback and every expected port', () => {
  const fixture = 'TCP 127.0.0.1:38373 0.0.0.0:0 LISTENING 805\nTCP [::]:99 [::]:0 LISTENING 900\n'
  assert.deepEqual(verifyListeners(fixture, 805, [38373]), [host + ':38373'])
  for (const row of ['', fixture.replace(host, '0.0.0.0'), fixture.replace(host, '[::]'),
    fixture.replace('805', '809'), fixture + 'TCP 127.0.0.1:12535 0.0.0.0:0 LISTENING 805']) {
    assert.throws(() => verifyListeners(row, 805, [38373]))
  }
})

test('trial arguments close optional surfaces and contain no credentials', () => {
  const args = weedArgs('school state')
  assert.equal(args[0], 'server')
  for (const flag of ['-ip=127.0.0.1','-ip.bind=127.0.0.1','-master.telemetry=false',
    '-webdav=false', '-s3.iam=false', '-s3.port.iceberg=0', '-s3.port.lance=0', '-dir=school state']) {
    assert.ok(args.includes(flag))
  }
  for (const port of Object.values(ports).filter(p => p !== ports.postgres)) {
    assert.equal(args.filter(arg => arg.endsWith('=' + port)).length, 1)
  }
  assert.doesNotMatch(args.join(' '), /password|secret|access.key|token|admin.ui/i)
  assert.match(postgresConf, /listen_addresses = '127\.0\.0\.1'/)
  assert.match(postgresConf, /password_encryption = 'scram-sha-256'/)
  assert.match(postgresConf, /port = 35473/)
})
