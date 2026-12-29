'use strict'
const { spawn } = require('node:child_process')
const { createHash, randomBytes } = require('node:crypto')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { guardedConfig } = require('./guard.cjs')
const { append } = require('./journal.cjs')
const readiness = require('./readiness.cjs')
const { recheckConnection } = require('./connection-check.cjs')

const hash = data => createHash('sha256').update(data).digest('hex')
const loopback = '127.0.0.1'
const proxyDigest = '2622e239c79df700b0eb92cbd950d1edee365e155a7859f358f0e55f002df591'

async function free(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createServer()
    socket.once('error', () => reject(Error('port occupied ' + port)))
    socket.listen(port, loopback, () => socket.close(resolve))
  })
}

async function alive(port, host, token) {
  try {
    const response = await fetch('http://' + loopback + ':' + port + '/', {
      method: 'HEAD', redirect: 'manual', headers: { Host: loopback + ':' + host, ...(token && { 'X-School-Proxy': token }) },
      signal: AbortSignal.timeout(6000),
    })
    return response.status >= 200 && response.status < 400
  } catch { return false }
}

function control(channel, command) {
  return new Promise(resolve => {
    const connection = net.createConnection(channel)
    connection.setTimeout(5000)
    connection.once('connect', () => connection.write(command + '\n'))
    connection.once('data', data => { resolve(data.toString()); connection.destroy() })
    connection.once('error', () => resolve(null))
    connection.once('timeout', () => { connection.destroy(); resolve(null) })
    connection.once('close', () => resolve(null))
  })
}

async function closeChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode) return
  await new Promise(resolve => {
    const timer = setTimeout(() => child.kill(), 20000)
    child.once('close', () => { clearTimeout(timer); resolve() })
    if (child.connected) child.send('drain-school-service', () => {})
    else child.kill()
  })
}

function controlChannel({ env, src, front = 3433 }) {
  const id = hash('school-laptop-control/' + env.SCHOOL_PILOT_MAINTENANCE_SECRET + '/' + front)
  const channel = process.platform === 'win32' ? '\\\\.\\pipe\\school-' + id : path.join(src, 'service.sock')
  return channel
}

function supervisorState(profile) {
  return control(controlChannel(profile), 'status')
}

async function service(profile, command) {
  const { node, web, src, env, front = 3433, back = 3434, config = path.join(__dirname, 'Caddyfile'),
    check = readiness, app = path.join(web, 'node_modules/next/dist/bin/next') } = profile
  const proxy = path.join(src, 'tools/caddy.exe')
  const channel = controlChannel(profile)
  const stopToken = hash('stop-school-service/' + env.SCHOOL_PILOT_MAINTENANCE_SECRET + '/' + front)
  const status = () => control(channel, 'status')
  const message = value => console.log('School service ' + value + ' on ' + loopback + ':' + front)
  const current = await status()
  if (command === 'status') {
    const responsive = current === 'ready' && await alive(front, front)
    message(current === 'ready' && !responsive ? 'unresponsive' : current || 'not supervised')
    if (!responsive) process.exitCode = 1
    return
  }
  if (command === 'health') {
    await check(profile)
    console.log('Database, archive and private storage ready')
    return
  }
  if (!['start', 'restart', 'stop', 'run'].includes(command)) throw Error('Expected start, restart, stop, health or status')
  if (command === 'restart' || command === 'stop') {
    if (current) {
      if ((await control(channel, stopToken)) !== 'stopping') throw Error('Supervisor did not confirm stop')
      for (let i = 0; i < 130 && await status(); i++) await delay(250)
      if (await status()) throw Error('Stop timed out')
    }
    if (command === 'stop') return message(current ? 'stopped' : 'not supervised')
  } else if (current) return message(current)
  if (hash(fs.readFileSync(proxy)) !== proxyDigest) throw Error('Unverified Caddy')
  if (!fs.existsSync(path.join(web, '.next/BUILD_ID'))) throw Error('Build missing')
  await Promise.all([free(front), free(back)])
  if (command !== 'run') {
    await check(profile)
    const supervisor = spawn(node, [profile.entry || process.argv[1], 'run'], {
      cwd: process.cwd(), env: profile.entry ? { ...process.env, SCHOOL_OPS_CHILD: '1' } : process.env,
      detached: true, windowsHide: true, stdio: 'ignore',
    })
    supervisor.on('error', () => { supervisor.failed = true })
    supervisor.unref()
    for (let i = 0; i < 180; i++) {
      await delay(500)
      if (supervisor.failed || supervisor.exitCode !== null) throw Error('Supervisor exited')
      if ((await status()) === 'ready' && await alive(front, front)) return message('ready')
    }
    throw Error('Startup timed out')
  }
  const token = profile.guardProxy ? randomBytes(32).toString('hex') : undefined
  const privateConfig = token && guardedConfig(fs.readFileSync(config, 'utf8'), front, back, token)
  const appEnv = token ? { ...env, SCHOOL_PROXY_PORT: String(back), SCHOOL_PROXY_TOKEN: token } : env
  let stopping = false, phase = 'starting', appChild, caddyChild
  const report = next => {
    if (next === phase) return
    phase = next
    append(src, 'service-events', next)
  }
  const stop = () => { stopping = true; report('stopping') }
  const server = net.createServer(socket => {
    socket.on('error', () => {})
    socket.setTimeout(2000, () => socket.destroy())
    socket.once('data', data => {
      if (data.toString() === stopToken + '\n') stop()
      socket.end(phase)
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(channel, resolve)
  })
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  const pause = async ms => {
    for (let n = 0; n < ms && !stopping; n += 250) await delay(250)
  }
  const startChild = (exe, args, options) => {
    const child = spawn(exe, args, { windowsHide: true, ...options })
    child.on('error', () => { child.failed = true })
    return child
  }
  const dead = child => !child || child.failed || child.exitCode !== null || !!child.signalCode
  let backoff = 1000, failures = 0
  try {
    while (!stopping) {
      try {
        await recheckConnection(() => check(profile), pause, () => stopping)
        if (stopping) break
        if (dead(appChild)) {
          await free(back)
          report('starting app')
          appChild = startChild(node, ['--require', path.join(__dirname, 'drain.cjs'), app, 'start',
            '--hostname', loopback, '--port', String(back)],
          { cwd: web, env: appEnv, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
          for (let i = 0; i < 45 && !dead(appChild) && !stopping; i++) {
            if (await alive(back, front, token)) break
            await pause(500)
          }
        }
        if (stopping) break
        if (dead(appChild) || !(await alive(back, front, token))) throw Error('app')
        if (dead(caddyChild)) {
          await free(front)
          report('starting proxy')
          caddyChild = startChild(proxy, ['run', '--config', token ? '-' : config, '--adapter', 'caddyfile'],
            { cwd: src, env: { SystemRoot: process.env.SystemRoot, APPDATA: src, LOCALAPPDATA: src,
              TEMP: src, TMP: src, USERPROFILE: src }, stdio: token ? ['pipe', 'ignore', 'ignore'] : 'ignore' })
          if (token) {
            caddyChild.stdin.on('error', () => {})
            caddyChild.stdin.end(privateConfig)
          }
          await pause(1000)
        }
        if (stopping) break
        if (dead(caddyChild) || !(await alive(front, front))) throw Error('proxy')
        report('ready')
        failures = 0
        backoff = 1000
        for (let n = 0; n < 60 && !stopping && !dead(appChild) && !dead(caddyChild); n++) await delay(250)
      } catch (error) {
        const component = ['app', 'proxy'].includes(error.message) ? error.message : 'dependencies'
        report('unavailable ' + component)
        if (component === 'dependencies' || ++failures >= 3) {
          await closeChild(appChild)
          if (component === 'proxy') await closeChild(caddyChild)
          failures = 0
        }
        await pause(backoff)
        backoff = Math.min(30000, backoff * 2)
      }
    }
  } finally {
    await closeChild(caddyChild)
    await closeChild(appChild)
    report('stopped')
    server.close()
  }
}

module.exports = { service, supervisorState, free }
