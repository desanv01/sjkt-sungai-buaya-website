'use strict'
const path = require('node:path')
const { execFile, spawn } = require('node:child_process')
const { promisify } = require('node:util')
const { setTimeout: wait } = require('node:timers/promises')
const { service, supervisorState, free } = require('./service.cjs')
const readiness = require('./readiness.cjs')
const { controls } = require('./control.cjs')
const { recover, fail } = require('./dependencies.cjs')
const { diagnose, summary, browserChecks, record } = require('./diagnostics.cjs')

function settings(profile) {
  if (process.platform !== 'win32' || process.version !== 'v24.24.0' ||
      process.execPath.toLowerCase() !== profile.node.toLowerCase() ||
      process.cwd() !== profile.root || (profile.env.SCHOOL_PILOT_MAINTENANCE_SECRET || '').length < 32 ||
      profile.env.SCHOOL_CMS_ENABLED !== 'true' || profile.env.SCHOOL_V3_FAMILY !== 'true') fail('CONFIG')
  readiness.profile(profile)
}

async function schedule(profile, action) {
  const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  try {
    const { stdout } = await promisify(execFile)(powershell,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(__dirname, 'watchdog.ps1'),
        '-Action', action, '-Node', profile.node, '-Entry', profile.entry],
      { cwd: profile.root, windowsHide: true, timeout: 40000 })
    return JSON.parse(stdout)
  } catch { fail('TASK') }
}

function scheduledBackup(profile) {
  return new Promise((resolve, reject) => {
    const child = spawn(profile.node, [profile.backup, 'scheduled'], {
      cwd: profile.root, windowsHide: true, stdio: 'ignore',
    })
    const failure = () => reject(Object.assign(Error('BACKUP'), { code: 'BACKUP' }))
    child.once('error', failure)
    child.once('exit', code => code === 0 ? resolve() : failure())
  })
}

function operator(profile) {
  const ready = async () => {
    if (await supervisorState(profile) !== 'ready') return false
    const checks = await browserChecks()
    return Object.values(checks).every(Boolean)
  }
  const controller = controls({
    src: profile.src,
    prepare: () => recover(() => readiness(profile)),
    stop: () => service(profile, 'stop'),
    offline: () => Promise.all([free(3433), free(3434)]),
    ready,
    start: async () => {
      // A live supervisor already retries its own children. Never restart
      // that process on a slow response or a single bad health observation.
      if (!await supervisorState(profile)) await service(profile, 'start')
      else {
        for (let i = 0; i < 15 && await supervisorState(profile) !== 'ready'; i++) await wait(2000)
      }
    },
  })
  return {
    controller,
    schedule: action => schedule(profile, action),
    diagnose: () => diagnose(profile, controller.state(), action => schedule(profile, action)),
    supervise: () => service(profile, 'run'),
    backup: () => scheduledBackup(profile),
    record: phase => record(profile.src, phase),
  }
}

async function command(action, api, print = console.log) {
  if (action === 'run' && process.env.SCHOOL_OPS_CHILD === '1') return api.supervise()
  if (['plan', 'schedule-status', 'install', 'uninstall'].includes(action)) {
    const status = await api.schedule(action)
    print(JSON.stringify(status, null, 2))
    if (action === 'install' && status.state !== 'enabled') fail('TASK')
    return
  }
  if (['diagnose', 'status'].includes(action)) {
    const report = await api.diagnose()
    print(action === 'status' ? summary(report) : JSON.stringify(report, null, 2))
    return report.ready ? 0 : 1
  }
  if (!['start', 'restart', 'stop', 'maintenance-begin', 'maintenance-end', 'watch'].includes(action)) fail('COMMAND')
  if (action === 'watch') {
    let phase
    try {
      phase = await api.controller.run(action)
      if (!api.record(phase)) fail('INTERNAL')
    } catch (error) {
      if (error.code === 'BUSY') return
      api.record(error)
      throw error
    }
    if (phase === 'ready') await api.backup()
    return
  }
  print('School site ' + await api.controller.run(action))
}

module.exports = { command, operator, settings }
