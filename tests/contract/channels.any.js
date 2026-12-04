// MessageChannel and BroadcastChannel.

async_test(t => {
  const { port1, port2 } = new MessageChannel()
  port2.onmessage = t.step_func_done(event =>
    assert_object_equals(event.data, { a: [1, 2] })
  )
  port1.postMessage({ a: [1, 2] })
}, 'A MessageChannel delivers structured messages')

async_test(t => {
  const { port1, port2 } = new MessageChannel()
  const buffer = new ArrayBuffer(8)
  port2.onmessage = t.step_func_done(event => {
    assert_equals(event.data.byteLength, 8)
    assert_equals(buffer.byteLength, 0, 'transferred, the buffer is detached')
  })
  port1.postMessage(buffer, [buffer])
}, 'A MessageChannel transfers ArrayBuffers')

async_test(t => {
  const outer = new MessageChannel()
  const inner = new MessageChannel()
  outer.port2.onmessage = t.step_func(event => {
    const port = event.ports[0]
    port.onmessage = t.step_func_done(message =>
      assert_equals(message.data, 'through')
    )
  })
  outer.port1.postMessage('port', [inner.port2])
  inner.port1.postMessage('through')
}, 'A port sent through a channel carries messages')

async_test(t => {
  const a = new BroadcastChannel('contract')
  const b = new BroadcastChannel('contract')
  a.onmessage = t.unreached_func('a channel hears its own messages')
  b.onmessage = t.step_func(event => {
    assert_equals(event.data, 'hello')
    a.close()
    b.close()
    setTimeout(() => t.done(), 20)
  })
  a.postMessage('hello')
}, 'BroadcastChannel delivers to the other channels of its name')
