'use strict'
const fs = require('node:fs')
const path = require('node:path')

function append(src, name, event) {
  // Callers supply a constant phase or a typed probe result. Never capture
  // command output, errors, headers, URLs, account data or the environment.
  try {
    const file = path.join(src, name + '.log')
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size || 0) >= 256 * 1024) {
      fs.renameSync(file, file + '.1')
    }
    fs.appendFileSync(file, new Date().toISOString() + ' ' + event + '\n', { mode: 0o600 })
    return true
  } catch { return false } // full disk must never crash the live supervisor
}
module.exports = { append }
