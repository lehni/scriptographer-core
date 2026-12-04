// EventSource against the contract server's /events.

async_test(t => {
  const source = new EventSource(`${CONTRACT.http}/events`)
  const got = []
  source.onopen = t.step_func(() => got.push('open'))
  source.onmessage = t.step_func(event => got.push(`message ${event.data}`))
  source.addEventListener(
    'second',
    t.step_func(event => {
      got.push(`second ${event.data} ${event.lastEventId}`)
      source.close()
      assert_array_equals(got, ['open', 'message one', 'second two 2'])
      assert_equals(source.readyState, EventSource.CLOSED)
      t.done()
    })
  )
}, 'EventSource opens and delivers messages and named events with their ids')
