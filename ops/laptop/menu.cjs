'use strict'

// Local-only menu. No HTTP handler, owner credentials, or backup key ever enter the browser.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { createInterface } = require('node:readline/promises')

const choices = [
  ['Check school site', 'ops', 'status'],
  ['Start or resume', 'ops', 'start'],
  ['Restart the school site', 'ops', 'restart', 'RESTART'],
  ['Pause until manually resumed', 'ops', 'stop', 'PAUSE'],
  ['Show service diagnostics', 'ops', 'diagnose'],
  ['Show automatic checks', 'ops', 'schedule-status'],
  ['Check backups', 'backup', 'status'],
  ['Create a verified backup if idle', 'backup', 'capture', 'BACKUP'],
  ['Verify the latest backup', 'backup', 'verify'],
]

function run(profile, group, action, args = [], capture = false) {
  const r = spawnSync(process.execPath, [profile[group],action,...args], {
    cwd: profile.root, windowsHide: true, encoding: 'utf8',
    stdio: capture ? ['ignore','pipe','ignore'] : ['ignore','inherit','inherit'],
  })
  if (r.error || r.status !== 0) throw Error('School command needs attention. Check diagnostics before trying again.')
  return r.stdout
}

async function menu(profile, terminal, write = console.log) {
  while (true) {
    write('\nSJK(T) Sungai Buaya   |   Private laptop\n')
    write('Visitors    http://127.0.0.1:3433/\nStaff       http://127.0.0.1:3433/staff/family\n')
    choices.forEach(([label],i) => write('  '+(i+1)+'   '+label))
    write('  0   Close this menu and leave the service as it is\n')
    const input = (await terminal.question('Select a number > ')).trim()
    if (input === '0') return
    const item = /^[1-9]$/.test(input) && choices[Number(input)-1]
    if (!item) { write('Please choose one of the listed numbers.'); continue }
    const [,group,action,confirm] = item
    if (confirm) {
      write('This can interrupt the school site. Confirm that editors have saved and signed out.')
      if (await terminal.question('Type '+confirm+' to continue, or Enter to cancel > ') !== confirm) {
        write('Cancelled.'); continue
      }
    }
    try {
      const args = []
      if (action === 'verify') {
        const id = JSON.parse(run(profile,group,'status',[],true)).id
        if (!/^snapshot-[0-9]{13}$/.test(id)) { write('No verified snapshot is available.'); continue }
        args.push(id)
      }
      run(profile,group,action,args)
    } catch {
      write('Check option 5 for service details or option 7 for the last backup decision.')
    }
    await terminal.question('\nPress Enter to return to the menu > ')
  }
}

if (require.main === module) {
  const root = path.resolve(process.cwd())
  const local = path.join(root,'.school-local','v3-run')
  const profile = {root,ops:path.join(local,'phase5-ops.cjs'),backup:path.join(local,'phase5-backup.cjs')}
  if (process.version !== 'v24.24.0' || !fs.existsSync(profile.ops) || !fs.existsSync(profile.backup)) {
    throw Error('Use the private school launcher with the pinned runtime.')
  }
  const terminal = createInterface({input:process.stdin,output:process.stdout})
  menu(profile,terminal).catch(() => {process.exitCode=1}).finally(()=>terminal.close())
}
module.exports = { menu }
