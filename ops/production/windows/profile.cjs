'use strict'
const { createHash } = require('node:crypto')
const { createServer } = require('node:net')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

const host = '127.0.0.1'
const ports = Object.freeze({
  postgres: 35473, s3: 38373, master: 38474, volume: 38375, filer: 38376,
  s3Grpc: 48373, masterGrpc: 48474, volumeGrpc: 48375, filerGrpc: 48376,
})
const hashes = {
  'pgsql/bin/initdb.exe': 'b38ead7c99f2a118f7b3cc8476fef6ffb8036701f23172194703659470d7f4de',
  'pgsql/bin/postgres.exe': '5add888b6226f47f8d9f33993eb85dc1131844fc8acd0ffb261d4a5482dc472c',
  'pgsql/bin/pg_ctl.exe': '8e0765a8c6261363febec1e8223b2459681b4f195c8980e6ce1417b7171d39c1',
  'pgsql/bin/pg_dump.exe': '44af4a2db82ef381524990da57d9fd34e680c5f71e28a3836076aac8a5f8529a',
  'pgsql/bin/pg_restore.exe': 'b0fae58ca028bf4e291b7708e5ab8144f1fc2c75154e5eaf0b025c1dab8785e3',
  'weed.exe': '7102555b4e11272c426db2d7cadf849628eb93f8ae60025d2473dff790319e4c',
}

// Bind the entire selected distribution, including DLLs, SQL bootstrap files,
// extension descriptors and time zone data. Refuse links or extra files.
function inventory(dir) {
  const files = []
  function walk(root, prefix) {
    for (const item of fs.readdirSync(root, { withFileTypes: true })) {
      const relative = prefix + item.name
      if (item.isDirectory()) walk(path.join(root, item.name), relative + '/')
      else if (item.isFile()) files.push(relative)
      else throw Error('Unexpected link or special file')
    }
  }
  walk(dir, '')
  const aggregate = createHash('sha256')
  const buffer = Buffer.alloc(1024 * 1024)
  for (const file of files.sort()) {
    const source = path.join(dir, file)
    assert.equal(fs.realpathSync(source), source)
    const hash = createHash('sha256')
    const fd = fs.openSync(source, 'r')
    try {
      let bytes
      while ((bytes = fs.readSync(fd, buffer, 0, buffer.length, null))) hash.update(buffer.subarray(0, bytes))
    } finally { fs.closeSync(fd) }
    const digest = hash.digest('hex')
    if (Object.hasOwn(hashes, file) && hashes[file] !== digest) throw Error('Unverified runtime file ' + file)
    aggregate.update(file + '\0' + digest + '\n')
  }
  return { count: files.length, sha256: aggregate.digest('hex') }
}

function verifyRuntime(dir) {
  assert.deepEqual(inventory(dir), { count: 727,
    sha256: '5dbf2d13ede9169d2819c8dc569dbb1f4cf056291659b03146a65b2065ac978f' })
}

function weedArgs(dir) {
  return ['server', '-s3', '-filer', '-dir=' + dir, '-ip=' + host, '-ip.bind=' + host,
    '-master.telemetry=false', '-master.volumePreallocate=false', '-volume.max=32',
    '-master.volumeSizeLimitMB=64', '-webdav=false', '-s3.iam=false',
    '-filer.disableDirListing=true', '-filer.exposeDirectoryData=false', '-filer.ui.deleteDir=false',
    '-s3.port.iceberg=0', '-s3.port.lance=0', '-s3.autoCreateBucket=false',
    ...['s3', 'master', 'volume', 'filer'].flatMap(name =>
      ['-' + name + '.port=' + ports[name], '-' + name + '.port.grpc=' + ports[name + 'Grpc']])]
}
const postgresConf = [
  "listen_addresses = '" + host + "'", 'port = ' + ports.postgres, 'max_connections = 16',
  'shared_buffers = 16MB', 'work_mem = 1MB', 'maintenance_work_mem = 16MB',
  "password_encryption = 'scram-sha-256'", "timezone = 'Asia/Kuala_Lumpur'",
  "log_timezone = 'UTC'", 'log_statement = none', 'log_min_error_statement = panic',
].join('\n') + '\n'

async function checkFree() {
  for (const port of Object.values(ports)) {
    await new Promise((resolve, reject) => {
      const server = createServer()
      server.once('error', reject)
      server.listen(port, host, () => server.close(resolve))
    })
  }
}

function verifyListeners(netstat, pid, expected) {
  const sockets = netstat.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/))
    .filter(fields => fields[0] === 'TCP' && fields.at(-1) === String(pid) &&
      (fields[3] === 'LISTENING' || fields[2] === '0.0.0.0:0' || fields[2] === '[::]:0'))
    .map(fields => fields[1]).sort()
  assert.deepEqual(sockets, expected.map(port => host + ':' + port).sort())
  return sockets
}
module.exports = { host, ports, inventory, verifyRuntime, weedArgs, postgresConf, checkFree, verifyListeners }
