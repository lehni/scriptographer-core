// Echoes each message, with what the worker's global scope says about itself.
importScripts('helper.js')
self.onmessage = event => {
  const data = event.data
  if (data instanceof ArrayBuffer)
    return postMessage({ bytes: data.byteLength }, [])
  postMessage({
    echo: data,
    helper: helper(),
    isWorker: typeof importScripts === 'function',
    name: self.name
  })
}
