// Windows does not deliver graceful TERM to child processes. Ask Next to drain in-process.
process.on('message', (message) => {
  if (message === 'drain-school-service') process.emit('SIGTERM', 'SIGTERM')
})
if (process.env.SCHOOL_PROXY_PORT) {
  require('./guard.cjs').protectServer(require('node:http'), Number(process.env.SCHOOL_PROXY_PORT), process.env.SCHOOL_PROXY_TOKEN)
  delete process.env.SCHOOL_PROXY_TOKEN
  delete process.env.SCHOOL_PROXY_PORT
}
