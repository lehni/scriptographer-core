// The contract tests' server, which every host's runner starts: `node tests/contract/server.mjs`
// prints `{"http":"http://127.0.0.1:<port>","ws":"ws://127.0.0.1:<port>"}` on its first line once
// it listens, and serves until it is stopped. No dependencies, so it runs on any Node 20 or newer.
//
// - `/resources/<file>`: the files of `tests/contract/resources`.
// - `/echo`: the request as JSON, `{ method, url, headers, body }` (headers lowercased).
// - `/status/<code>`: an empty answer with that status.
// - `/redirect?to=<path>`: a 302 to the path.
// - `/bytes`: the 256 bytes 0 to 255.
// - `/stream`: three text chunks, 50 ms apart.
// - `/slow`: an answer after two seconds, for aborts.
// - `/events`: server-sent events `one` and `two` (the second with an id and event type), then
//   the connection stays open.
// - `/ws`: a WebSocket that echoes text and bytes; the text `close` closes it with 4000 `bye`.

import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const resources = fileURLToPath(new URL('resources/', import.meta.url))
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.txt': 'text/plain'
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost')
  const path = url.pathname
  if (path.startsWith('/resources/')) {
    const file = normalize(join(resources, path.slice('/resources/'.length)))
    if (!file.startsWith(resources)) return end(response, 404)
    try {
      const body = await readFile(file)
      response.writeHead(200, {
        'Content-Type': types[extname(file)] ?? 'application/octet-stream'
      })
      return response.end(body)
    } catch {
      return end(response, 404)
    }
  }
  if (path === '/echo') {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const echo = {
      method: request.method,
      url: request.url,
      headers: request.headers,
      body: Buffer.concat(chunks).toString()
    }
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'X-Contract': 'echo'
    })
    return response.end(JSON.stringify(echo))
  }
  if (path.startsWith('/status/'))
    return end(response, Number(path.slice('/status/'.length)))
  if (path === '/redirect') {
    response.writeHead(302, { Location: url.searchParams.get('to') ?? '/echo' })
    return response.end()
  }
  if (path === '/bytes') {
    response.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    return response.end(Buffer.from(Array.from({ length: 256 }, (_, i) => i)))
  }
  if (path === '/stream') {
    response.writeHead(200, { 'Content-Type': 'text/plain' })
    for (const chunk of ['one ', 'two ', 'three']) {
      response.write(chunk)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return response.end()
  }
  if (path === '/slow') {
    await new Promise(resolve => setTimeout(resolve, 2000))
    return end(response, 200)
  }
  if (path === '/events') {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache'
    })
    response.write('data: one\n\n')
    response.write('id: 2\nevent: second\ndata: two\n\n')
    return
  }
  end(response, 404)
})

function end(response, status) {
  response.writeHead(status)
  response.end()
}

// The WebSocket echo (RFC 6455): client frames are masked, ours aren't.
server.on('upgrade', (request, socket) => {
  if (new URL(request.url, 'http://localhost').pathname !== '/ws')
    return socket.destroy()
  const accept = createHash('sha1')
    .update(
      request.headers[
        'sec-websocket-key'
      ] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
    )
    .digest('base64')
  const protocol = request.headers['sec-websocket-protocol']
    ?.split(',')[0]
    .trim()
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n` +
    (protocol ? `Sec-WebSocket-Protocol: ${protocol}\r\n` : '') +
    '\r\n'
  )
  let buffer = Buffer.alloc(0)
  socket.on('data', data => {
    buffer = Buffer.concat([buffer, data])
    for (let frame; (frame = readFrame(buffer));) {
      buffer = buffer.subarray(frame.length)
      if (frame.opcode === 8)
        return closeWith(
          socket,
          frame.payload.length >= 2 ? frame.payload.readUInt16BE(0) : 1000,
          ''
        )
      if (frame.opcode === 9) socket.write(writeFrame(10, frame.payload))
      else if (frame.opcode === 1 && frame.payload.toString() === 'close')
        closeWith(socket, 4000, 'bye')
      else if (frame.opcode === 1 || frame.opcode === 2)
        socket.write(writeFrame(frame.opcode, frame.payload))
    }
  })
  socket.on('error', () => {})
})

function readFrame(buffer) {
  if (buffer.length < 2) return null
  const opcode = buffer[0] & 0x0f
  let size = buffer[1] & 0x7f
  let at = 2
  if (size === 126) {
    if (buffer.length < 4) return null
    size = buffer.readUInt16BE(2)
    at = 4
  } else if (size === 127) {
    if (buffer.length < 10) return null
    size = Number(buffer.readBigUInt64BE(2))
    at = 10
  }
  const masked = buffer[1] & 0x80
  const mask = masked ? buffer.subarray(at, at + 4) : null
  at += masked ? 4 : 0
  if (buffer.length < at + size) return null
  const payload = Buffer.from(buffer.subarray(at, at + size))
  if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]
  return { opcode, payload, length: at + size }
}

function writeFrame(opcode, payload) {
  const head =
    payload.length < 126
      ? Buffer.from([0x80 | opcode, payload.length])
      : Buffer.alloc(4)
  if (payload.length >= 126) {
    head[0] = 0x80 | opcode
    head[1] = 126
    head.writeUInt16BE(payload.length, 2)
  }
  return Buffer.concat([head, payload])
}

function closeWith(socket, code, reason) {
  const payload = Buffer.alloc(2 + Buffer.byteLength(reason))
  payload.writeUInt16BE(code, 0)
  payload.write(reason, 2)
  socket.end(writeFrame(8, payload))
}

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address()
  console.log(
    JSON.stringify({
      http: `http://127.0.0.1:${port}`,
      ws: `ws://127.0.0.1:${port}`
    })
  )
})
