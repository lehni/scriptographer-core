// WebSocket against the contract server's echo.

async_test(t => {
  const socket = new WebSocket(`${CONTRACT.ws}/ws`)
  socket.onopen = t.step_func(() => socket.send('ping'))
  socket.onmessage = t.step_func(event => {
    assert_equals(event.data, 'ping')
    socket.close(1000, 'done')
  })
  socket.onclose = t.step_func_done(event => {
    assert_equals(event.code, 1000)
    assert_true(event.wasClean)
  })
  socket.onerror = t.unreached_func('error')
}, 'A WebSocket sends and receives text, and closes')

async_test(t => {
  const socket = new WebSocket(`${CONTRACT.ws}/ws`)
  socket.binaryType = 'arraybuffer'
  socket.onopen = t.step_func(() => socket.send(new Uint8Array([1, 2, 3])))
  socket.onmessage = t.step_func(event => {
    assert_true(event.data instanceof ArrayBuffer)
    assert_array_equals(Array.from(new Uint8Array(event.data)), [1, 2, 3])
    socket.close()
  })
  socket.onclose = t.step_func_done()
}, 'A WebSocket sends and receives bytes')

async_test(t => {
  const socket = new WebSocket(`${CONTRACT.ws}/ws`)
  socket.onopen = t.step_func(() => socket.send('close'))
  socket.onclose = t.step_func_done(event => {
    assert_equals(event.code, 4000)
    assert_equals(event.reason, 'bye')
  })
}, 'A WebSocket the server closes reports its code and reason')

async_test(t => {
  const socket = new WebSocket(`${CONTRACT.ws}/ws`, ['chat', 'other'])
  socket.onopen = t.step_func_done(() => {
    assert_equals(socket.protocol, 'chat')
    socket.close()
  })
}, 'A WebSocket gets the protocol the server chose')

async_test(t => {
  const socket = new WebSocket('ws://127.0.0.1:1/')
  socket.onerror = t.step_func(() => {})
  socket.onclose = t.step_func_done(event => assert_false(event.wasClean))
}, 'A WebSocket that cannot connect closes uncleanly')
