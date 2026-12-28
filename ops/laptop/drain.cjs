// Windows does not deliver graceful TERM to child processes. Ask Next to drain in-process.
process.on('message', (message) => {
  if (message === 'drain-school-service') process.emit('SIGTERM', 'SIGTERM')
})
