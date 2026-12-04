// Timers: order, arguments, clearing, intervals and microtasks.

async_test(t => {
  const order = []
  setTimeout(() => order.push('timeout 20'), 20)
  setTimeout(() => order.push('timeout 0'), 0)
  queueMicrotask(() => order.push('microtask'))
  Promise.resolve().then(() => order.push('promise'))
  setTimeout(
    t.step_func_done(() =>
      assert_array_equals(order, [
        'microtask', 'promise', 'timeout 0', 'timeout 20'
      ])
    ),
    50
  )
}, 'Microtasks run before timers, and timers in the order they are due')

async_test(t => {
  setTimeout(
    t.step_func_done((a, b) => assert_array_equals([a, b], [1, 'two'])),
    0,
    1,
    'two'
  )
}, 'setTimeout() passes its extra arguments')

async_test(t => {
  const id = setTimeout(t.unreached_func('a cleared timeout ran'), 10)
  clearTimeout(id)
  setTimeout(() => t.done(), 30)
}, 'clearTimeout() cancels a timeout')

async_test(t => {
  let count = 0
  const id = setInterval(
    t.step_func(() => {
      if (++count === 3) {
        clearInterval(id)
        setTimeout(
          t.step_func_done(() => assert_equals(count, 3)),
          40
        )
      }
    }),
    5
  )
}, 'setInterval() repeats until clearInterval()')

promise_test(async () => {
  // From a turn of its own: a timeout set later in a long turn counts from the turn's start in
  // the Rust runtime, which is its host's timer clock.
  await new Promise(resolve => setTimeout(resolve, 0))
  const start = performance.now()
  await new Promise(resolve => setTimeout(resolve, 30))
  assert_greater_than_equal(performance.now() - start, 25)
}, 'A timeout waits its delay, by performance.now()')

test(() => {
  assert_equals(typeof setTimeout(() => {}, 0), 'number')
  assert_not_equals(
    setTimeout(() => {}, 0),
    setTimeout(() => {}, 0)
  )
}, 'Timer ids are distinct numbers')
