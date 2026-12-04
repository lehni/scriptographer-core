// fetch() and XMLHttpRequest against the contract server.

promise_test(async () => {
  const response = await fetch(`${CONTRACT.http}/resources/data.txt`)
  assert_true(response.ok)
  assert_equals(response.status, 200)
  assert_equals(await response.text(), 'Scriptographer\n')
}, 'fetch() reads a text file')

promise_test(async () => {
  const response = await fetch(`${CONTRACT.http}/echo?x=1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Test': 'yes' },
    body: JSON.stringify({ a: 1 })
  })
  const echo = await response.json()
  assert_equals(echo.method, 'POST')
  assert_equals(echo.url, '/echo?x=1')
  assert_equals(echo.headers['x-test'], 'yes')
  assert_equals(echo.body, '{"a":1}')
  assert_equals(response.headers.get('X-Contract'), 'echo')
}, 'fetch() sends its method, headers and body, and gives the response headers')

promise_test(async () => {
  const response = await fetch(`${CONTRACT.http}/status/404`)
  assert_false(response.ok)
  assert_equals(response.status, 404)
}, 'fetch() resolves with an error status')

promise_test(async () => {
  const response = await fetch(
    `${CONTRACT.http}/redirect?to=/resources/data.txt`
  )
  assert_true(response.redirected)
  assert_equals(response.url, `${CONTRACT.http}/resources/data.txt`)
  assert_equals(await response.text(), 'Scriptographer\n')
}, 'fetch() follows redirects')

promise_test(async () => {
  const bytes = new Uint8Array(
    await (await fetch(`${CONTRACT.http}/bytes`)).arrayBuffer()
  )
  assert_equals(bytes.length, 256)
  assert_equals(bytes[0], 0)
  assert_equals(bytes[255], 255)
}, 'fetch() reads bytes as they are')

promise_test(async () => {
  const response = await fetch(`${CONTRACT.http}/stream`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let chunks = 0
  for (let r; !(r = await reader.read()).done; chunks++)
    text += decoder.decode(r.value, { stream: true })
  assert_equals(text, 'one two three')
  assert_greater_than_equal(chunks, 1)
}, 'fetch() streams a body')

promise_test(async t => {
  const controller = new AbortController()
  const request = fetch(`${CONTRACT.http}/slow`, { signal: controller.signal })
  t.step_timeout(() => controller.abort(), 10)
  await promise_rejects_dom(t, 'AbortError', request)
}, 'An aborted fetch() rejects with an AbortError')

promise_test(async t => {
  await promise_rejects_js(t, TypeError, fetch('http://127.0.0.1:1/'))
}, 'fetch() rejects with a TypeError when it cannot connect')

promise_test(async () => {
  assert_equals(
    await (await fetch('data:text/plain,hello%20there')).text(),
    'hello there'
  )
}, 'fetch() reads data: URLs')

async_test(t => {
  const request = new XMLHttpRequest()
  request.open('GET', `${CONTRACT.http}/resources/data.txt`)
  request.onload = t.step_func_done(() => {
    assert_equals(request.status, 200)
    assert_equals(request.responseText, 'Scriptographer\n')
  })
  request.onerror = t.unreached_func('error')
  request.send()
}, 'XMLHttpRequest reads a text file')

async_test(t => {
  const request = new XMLHttpRequest()
  request.open('POST', `${CONTRACT.http}/echo`)
  request.responseType = 'json'
  request.onload = t.step_func_done(() =>
    assert_equals(request.response.body, 'posted')
  )
  request.send('posted')
}, 'XMLHttpRequest posts a body and parses JSON')
