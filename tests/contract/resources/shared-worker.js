// Counts its connections, and answers each port with the count.
let connections = 0
self.onconnect = event => {
  const port = event.ports[0]
  connections++
  port.onmessage = message =>
    port.postMessage({ echo: message.data, connections })
  port.start()
}
