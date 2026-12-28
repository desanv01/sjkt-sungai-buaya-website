'use strict'

// Retry only transient transport failures on a running service. A failed
// permissions, role, schema, archive or bucket check must stop it immediately.
async function recheckConnection(check, wait, stopped) {
  try {
    await check()
  } catch (error) {
    const code = error?.code || error?.cause?.code
    if (!['ETIMEDOUT', 'ECONNRESET', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
        && !['TimeoutError', 'AbortError'].includes(error?.name)
        && !['timeout expired', 'Query read timeout', 'timeout exceeded when trying to connect'].includes(error?.message)) {
      throw error
    }
    await wait(750)
    if (!stopped()) await check()
  }
}

module.exports = { recheckConnection }
