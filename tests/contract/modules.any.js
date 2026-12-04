// import(): modules next to the test.

promise_test(async () => {
  const module = await import('./resources/module.mjs')
  assert_equals(module.answer, 42)
  assert_equals(module.default('you'), 'Hello, you')
}, 'import() loads a module next to the script')

promise_test(async () => {
  const [a, b] = await Promise.all([
    import('./resources/module.mjs'),
    import('./resources/module.mjs')
  ])
  assert_equals(a, b)
}, 'A module is loaded once')

promise_test(async t => {
  await promise_rejects_js(t, Error, import('./resources/missing.mjs'))
}, 'import() of a missing module rejects')
