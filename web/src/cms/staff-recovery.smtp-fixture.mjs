import { once } from 'node:events'
import { createServer } from 'node:net'

function decodeHtml(message) {
  const divider = message.indexOf('\r\n\r\n')
  const headers = message.slice(0, divider)
  const body = message.slice(divider + 4)
  if (/^Content-Transfer-Encoding: base64\s*$/im.test(headers)) {
    return Buffer.from(body, 'base64').toString('utf8')
  }
  if (/^Content-Transfer-Encoding: quoted-printable\s*$/im.test(headers)) {
    return body.replace(/=\r\n/g, '').replace(/=([a-f0-9]{2})/gi,
      (_, digits) => String.fromCharCode(Number.parseInt(digits, 16)))
  }
  return body
}

export async function startStaffSmtpFixture() {
  const messages = []
  const connections = new Set()
  let connectionCount = 0
  let refuseNextMessage = false
  const server = createServer(socket => {
    connectionCount += 1
    connections.add(socket)
    socket.setEncoding('utf8')
    socket.on('close', () => connections.delete(socket))
    socket.on('error', () => socket.destroy())
    const reply = line => socket.write(line + '\r\n')
    let pending = ''
    let recipient
    let message

    reply('220 localhost synthetic SMTP fixture')
    socket.on('data', chunk => {
      pending += chunk
      let delimiter
      while ((delimiter = pending.indexOf('\r\n')) !== -1) {
        const line = pending.slice(0, delimiter)
        pending = pending.slice(delimiter + 2)
        if (message !== undefined) {
          if (line !== '.') {
            message.push(line.startsWith('..') ? line.slice(1) : line)
          } else {
            if (refuseNextMessage) {
              refuseNextMessage = false
              reply('451 synthetic relay rejection')
            } else {
              messages.push({ recipient, html: decodeHtml(message.join('\r\n')) })
              reply('250 synthetic message accepted')
            }
            message = undefined
          }
          continue
        }

        const [command] = line.split(' ', 1)
        switch (command.toUpperCase()) {
          case 'EHLO':
          case 'HELO':
          case 'MAIL':
            recipient = undefined
            reply('250 localhost')
            break
          case 'RCPT': {
            const match = /^RCPT TO:<([^<>@\s]+@[^<>@\s]+\.invalid)>$/iu.exec(line)
            if (!match) {
              reply('550 synthetic recipients only')
            } else {
              recipient = match[1]
              reply('250 synthetic recipient accepted')
            }
            break
          }
          case 'DATA':
            if (!recipient) reply('503 recipient required')
            else {
              message = []
              reply('354 end data with a dot')
            }
            break
          case 'QUIT':
            socket.end('221 goodbye\r\n')
            break
          default:
            reply('502 command unavailable in fixture')
        }
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    port: server.address().port,
    messages,
    connections: () => connectionCount,
    refuseNext: () => { refuseNextMessage = true },
    async close() {
      for (const socket of connections) socket.destroy()
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    },
  }
}
