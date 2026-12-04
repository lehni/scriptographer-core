// Dedicated and shared workers, next to the test in resources/.

async_test(t => {
  const worker = new Worker('resources/worker.js', { name: 'contract' })
  worker.onmessage = t.step_func_done(event => {
    assert_object_equals(event.data, {
      echo: { a: 1 },
      helper: 'helped',
      isWorker: true,
      name: 'contract'
    })
    worker.terminate()
  })
  worker.onerror = t.unreached_func('error')
  worker.postMessage({ a: 1 })
}, 'A worker runs its script with importScripts() and echoes messages')

async_test(t => {
  const worker = new Worker('resources/worker.js')
  const buffer = new ArrayBuffer(16)
  worker.onmessage = t.step_func_done(event => {
    assert_equals(event.data.bytes, 16)
    assert_equals(buffer.byteLength, 0)
    worker.terminate()
  })
  worker.postMessage(buffer, [buffer])
}, 'A worker receives transferred ArrayBuffers')

async_test(t => {
  const worker = new Worker('resources/missing.js')
  worker.onerror = t.step_func_done(event => event.preventDefault())
}, 'A worker whose script is missing reports an error')

async_test(t => {
  const a = new SharedWorker('resources/shared-worker.js', 'contract')
  const b = new SharedWorker('resources/shared-worker.js', 'contract')
  a.port.onmessage = t.step_func(() => b.port.postMessage('b'))
  b.port.onmessage = t.step_func_done(event => {
    assert_equals(event.data.echo, 'b')
    assert_equals(event.data.connections, 2)
  })
  a.port.start()
  b.port.start()
  a.port.postMessage('a')
}, 'Shared workers of one name share their global scope')
