'use strict'

// Standalone entry for an already provisioned Windows review profile.
// Load only school server settings from the operator's protected environment.
const fs = require('node:fs')
const path = require('node:path')
const { service } = require('./service.cjs')

async function main() {
  if (process.platform !== 'win32' || process.version !== 'v24.24.0') {
    throw Error('Use the pinned Windows Node toolchain')
  }
  const state = process.env.SCHOOL_V3_STATE
  if (!state || !path.isAbsolute(state)) throw Error('Missing absolute private state path')
  const src = fs.realpathSync(state)
  const web = fs.realpathSync(path.join(__dirname, '../../web'))
  if (src.toLowerCase().startsWith(web.toLowerCase() + path.sep) || src.toLowerCase() === web.toLowerCase()) {
    throw Error('Store state outside the web tree')
  }
  if ((process.env.SCHOOL_PILOT_MAINTENANCE_SECRET || '').length < 32 ||
      process.env.SCHOOL_CMS_ENABLED !== 'true' || process.env.SCHOOL_V3_FAMILY !== 'true') {
    throw Error('Incomplete review profile')
  }
  await service({ web, src, node: process.execPath, env: process.env }, process.argv[2])
}

main().catch(error => {
  console.error('School operator failed', error.code || error.name)
  process.exitCode = 1
})
