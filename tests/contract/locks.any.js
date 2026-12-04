// Web Locks.

promise_test(async () => {
  const order = []
  const first = navigator.locks.request('contract', async () => {
    order.push('first')
    await new Promise(resolve => setTimeout(resolve, 20))
    order.push('first done')
  })
  const second = navigator.locks.request('contract', () => order.push('second'))
  await Promise.all([first, second])
  assert_array_equals(order, ['first', 'first done', 'second'])
}, 'An exclusive lock waits for the one before it')

promise_test(async () => {
  let shared = 0
  await Promise.all(
    [1, 2].map(() =>
      navigator.locks.request(
        'contract-shared',
        { mode: 'shared' },
        async () => {
          shared++
          await new Promise(resolve => setTimeout(resolve, 10))
          assert_equals(shared, 2, 'both shared locks are held at once')
        }
      )
    )
  )
}, 'Shared locks are held together')

promise_test(async () => {
  await navigator.locks.request('contract-held', async () => {
    const result = await navigator.locks.request(
      'contract-held',
      { ifAvailable: true },
      lock => lock
    )
    assert_equals(result, null)
    const { held } = await navigator.locks.query()
    assert_true(held.some(lock => lock.name === 'contract-held'))
  })
}, 'ifAvailable gives null for a held lock, and query() lists it')
