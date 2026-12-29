'use strict'
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { setTimeout: delay } = require('node:timers/promises')
const run = promisify(execFile)

const project = 'vasu-school-v3'
const expected = {
  postgres: ['postgres:17.12-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7',
    'postgres_data', '/var/lib/postgresql/data', '5432/tcp', '35466'],
  objects: ['chrislusf/seaweedfs:4.57@sha256:ac75168c58bd25cb9a01ae7e41647373c53a20894ed5696f3aa2d17f12a29e6f',
    'object_data', '/data', '8333/tcp', '38366'],
}

function fail(code) { throw Object.assign(Error(code), { code }) }
async function docker(args) {
  // The selected Desktop engine must be local. Never honour a remote context or host override.
  const exe = path.join(process.env.ProgramFiles, 'Docker/Docker/resources/bin/docker.exe')
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^DOCKER_/i.test(name)))
  try {
    const { stdout } = await run(exe, ['--host', 'npipe:////./pipe/dockerDesktopLinuxEngine', ...args],
      { windowsHide: true, env, timeout: 10000, maxBuffer: 64 * 1024 })
    return stdout.trim()
  } catch { fail('DOCKER') }
}

// Narrow projection prevents container environment variables entering output or logs.
const projection = ['.Id', '.Name', '.Config.Image', '.HostConfig.PortBindings', '.Mounts',
  '.HostConfig.NetworkMode', '.State.Status', '.HostConfig.RestartPolicy',
  '.State.Health.Status', '.HostConfig.PublishAllPorts']
  .map(field => field === '.State.Health.Status' ? '{{with index .State "Health"}}{{.Status}}{{else}}none{{end}}' :
    '{{json ' + field + '}}').join('|')

async function inspect(call = docker) {
  const ids = (await call(['ps', '-a', '--no-trunc', '--filter', 'label=com.docker.compose.project=' + project,
    '--format', '{{.ID}}'])).split(/\r?\n/)
  if (ids.length !== 2 || ids.some(id => !/^[a-f0-9]{64}$/.test(id))) fail('CONTAINERS')
  const lines = await call(['inspect', '--type', 'container', '--format', projection, ...ids])
  const result = {}
  for (const line of lines.split(/\r?\n/)) {
    const [id, name, image, ports, mounts, network, state, restart, health, publishAll] = line.split('|')
      .map((value, index) => index === 8 ? value : JSON.parse(value))
    const key = Object.keys(expected).find(k => name === '/' + project + '-' + k + '-1')
    if (!key || result[key] || !ids.includes(id)) fail('CONTAINERS')
    const [pin, volume, dest, internal, external] = expected[key]
    const [mount] = mounts
    const [binding] = ports?.[internal] || []
    if (image !== pin || mounts.length !== 1 || mount.Type !== 'volume' || mount.Name !== project + '_' + volume ||
      mount.Destination !== dest || !mount.RW || network !== project + '_default' ||
      !binding || ports[internal].length !== 1 || Object.keys(ports).length !== 1 || publishAll ||
      binding.HostIp !== '127.0.0.1' || binding.HostPort !== external ||
      restart.Name !== 'on-failure' || restart.MaximumRetryCount !== 5) fail('DRIFT')
    result[key] = { id, state, health }
  }
  if (!result.objects || !result.postgres) fail('CONTAINERS')
  return result
}

async function recover(check, call = docker, wait = delay) {
  // Only start stopped, existing exact IDs. Never pull, create, rebuild, restart
  // a running container, unpause an intentionally paused one or touch volumes.
  const started = new Set()
  let failure = 'DOCKER'
  for (const ms of [0, 1500, 3000, 6000, 12000, 24000]) {
    if (ms) await wait(ms)
    try {
      const services = Object.values(await inspect(call))
      if (services.some(c => !['running', 'exited', 'created', 'restarting'].includes(c.state))) fail('PAUSED')
      const pending = services.filter(c => c.state === 'exited' || c.state === 'created')
      if (pending.length) {
        for (const { id } of pending) {
          if (started.has(id)) fail('CRASH')
          started.add(id)
          await call(['start', id])
        }
        failure = 'STARTING'
        continue
      }
      if (services.some(c => c.state !== 'running' || !['healthy', 'none'].includes(c.health))) {
        failure = 'STARTING'
        continue
      }
      // Installed SeaweedFS may predate Compose's healthcheck. Always verify
      // signed bucket access, anonymous denial and the actual DB/schema.
      try { await check(); return } catch { failure = 'UNREADY' }
    } catch (error) {
      if (error.code !== 'DOCKER') throw error
      failure = 'DOCKER'
    }
  }
  fail(failure)
}
module.exports = { inspect, recover, expected, fail }
