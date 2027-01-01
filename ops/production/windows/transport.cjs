'use strict'
const path = require('node:path')
const fs = require('node:fs')
const tls = require('node:tls')
const assert = require('node:assert/strict')
const { ports, host } = require('./profile.cjs')
const components = ['master', 'volume', 'filer']
function prepare(dir, run, shell) {
  assert.ok(path.isAbsolute(shell) && path.basename(shell).toLowerCase() === 'pwsh.exe')
  run(shell, ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'New-TrialTransport.ps1'), '-Directory', dir])
  const config = path.join(dir, '.seaweedfs')
  const file = name => JSON.stringify(path.join(config, name).replaceAll('\\','/'))
  const ca = 'ca = ' + file('ca.pem')
  const pair = 'cert = ' + file('service.pem') + '\nkey = ' + file('service.key')
  const toml = ['[grpc]', ca, 'verify_server_host = true',
    ...[...components, 's3', 'client'].flatMap(name => ['[grpc.' + name + ']', pair]),
    '[https.client]', 'enabled = true', ca, pair,
    ...components.flatMap(name => ['[https.' + name + ']', ca, pair])].join('\n') + '\n'
  fs.writeFileSync(path.join(config, 'security.toml'), toml, { flag: 'wx' })
}

function handshake(dir, port, identity) {
  const pem = name => fs.readFileSync(path.join(dir, '.seaweedfs', name))
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, ca: pem('ca.pem'), maxVersion: 'TLSv1.2',
      ...(identity && { cert: pem('service.pem'), key: pem('service.key') }),
      ALPNProtocols: port > 40000 ? ['h2'] : ['http/1.1'] })
    const finish = value => { socket.destroy(); resolve(value) }
    socket.once('secureConnect', () => finish(true))
    socket.setTimeout(3000, () => { socket.destroy(); reject(Error('TLS timeout')) })
    socket.once('error', error => {
      if (!identity && /ALERT_HANDSHAKE_FAILURE|ALERT_BAD_CERTIFICATE|ALERT_CERTIFICATE_REQUIRED/.test(error.code)) {
        return finish(false)
      }
      reject(error)
    })
  })
}

async function verifyTransport(dir) {
  const checked = []
  for (const name of [...components, 'masterGrpc', 'volumeGrpc', 'filerGrpc', 's3Grpc']) {
    const port = ports[name]
    assert.ok(await handshake(dir, port, true))
    assert.equal(await handshake(dir, port, false), false)
    checked.push(port)
  }
  return checked
}
module.exports = { prepare, verifyTransport }
