'use strict'
const { setTimeout: delay } = require('node:timers/promises')

// A missing control pipe is not proof that both old listeners closed.
// Wait only for address conflicts, without signalling the port owner.
async function awaitRelease(ports, free, wait = delay) {
  for (let n = 0; ; n++) {
    const checks = await Promise.allSettled(ports.map(free))
    const failures = checks.filter(c => c.status === 'rejected')
    if (!failures.length) return
    const other = failures.find(c => c.reason?.code !== 'EADDRINUSE')
    if (other || n === 12) throw (other || failures[0]).reason
    await wait(250)
  }
}

// Only the supervisor's opt-in app owns this private IPC channel. A missing
// heartbeat, a browser disconnect or an unrelated IPC message cannot trigger it.
function onSupervisorLoss(child, schedule = setTimeout) {
  let draining = false
  function drain() {
    if (draining) return
    draining = true
    // Next installs SIGTERM during startup. An earlier orphan must not bind.
    if (!child.emit('SIGTERM', 'SIGTERM')) child.exit(1)
  }
  child.on('message', message => { if (message === 'drain-school-service') drain() })
  function lost() {
    // On explicit shutdown the supervisor already enforces its drain budget.
    // On orphaning, let in-flight work finish but do not leave a writer behind.
    schedule(() => child.exit(1), 20000).unref()
    drain()
  }
  if (child.connected) child.once('disconnect', lost)
  else lost()
}

module.exports = { awaitRelease, onSupervisorLoss }
