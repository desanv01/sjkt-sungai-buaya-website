'use strict'

// Caddy reads this through stdin. Admin, autosave and access logs stay disabled.
// Only the opt-in profile receives a fresh, single-launch proxy credential.
function guardedConfig(base, front, back, token) {
  const host = '127.0.0.1:' + front
  const upstream = 'reverse_proxy 127.0.0.1:' + back + ' {'
  if (!/^[a-f0-9]{64}$/.test(token) || !base.includes(upstream) ||
      !base.includes('header_up Host ' + host) || !base.includes('respond @badHost 421') ||
      !base.includes('admin off') || !base.includes('persist_config off') ||
      /^\s*(?:log|debug|import)\b/m.test(base)) throw Error('Invalid private proxy configuration')
  return base
    .replace('respond @badHost 421', [
      'header >Cache-Control "private, no-store"',
      'respond @badHost 421',
      '@foreign expression `' +
        '{http.request.header.Origin} != "" && {http.request.header.Origin} != "http://' + host + '"`',
      'respond @foreign 403',
    ].join('\n\t\t'))
    .replace('respond @large 413', 'respond @large "Upload exceeds the school size limit" 413')
    .replace(upstream, upstream + '\n\t\t\theader_up X-School-Proxy ' + token)
}

function refuseDuringDrain(event, res) {
  if (event === 'upgrade' || event === 'connect') res.destroy()
  else res.writeHead(503, { 'Cache-Control': 'private, no-store', Connection: 'close', 'Retry-After': '30' }).end()
  return true
}

function protectServer(http, port, token, draining = () => false) {
  if (!Number.isInteger(port) || port < 1 || !/^[a-f0-9]{64}$/.test(token)) throw Error('Proxy profile missing')
  // next start owns HTTP server creation. Intercept only the scoped listener,
  // before it is bound, preserving its existing graceful shutdown and upgrades.
  const listen = http.Server.prototype.listen
  http.Server.prototype.listen = function (...args) {
    if (Number(args[0]?.port ?? args[0]) === port) {
      const emit = this.emit
      this.emit = function (event, ...values) {
        if (['request', 'upgrade', 'connect', 'checkContinue', 'checkExpectation'].includes(event)) {
          const [req, res] = values
          if (req.headers['x-school-proxy'] !== token) {
            if (event === 'upgrade' || event === 'connect') res.destroy()
            else res.writeHead(403, { 'Cache-Control': 'private, no-store', Connection: 'close' }).end()
            return true
          }
          // Keep the authenticated proxy connected for existing responses, but
          // never dispatch new requests to Next once a planned drain begins.
          if (draining()) return refuseDuringDrain(event, res)
          delete req.headers['x-school-proxy']
          for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2) {
            if (req.rawHeaders[i].toLowerCase() === 'x-school-proxy') req.rawHeaders.splice(i, 2)
          }
        }
        return emit.call(this, event, ...values)
      }
      http.Server.prototype.listen = listen
    }
    return listen.apply(this, args)
  }
}

module.exports = { guardedConfig, protectServer, refuseDuringDrain }
