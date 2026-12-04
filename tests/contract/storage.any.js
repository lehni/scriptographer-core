// localStorage and sessionStorage.

for (const name of ['localStorage', 'sessionStorage']) {
  test(() => {
    const storage = globalThis[name]
    storage.clear()
    storage.setItem('b', '2')
    storage.setItem('a', 1)
    assert_equals(storage.getItem('a'), '1', 'values are strings')
    assert_equals(storage.getItem('missing'), null)
    assert_equals(storage.length, 2)
    assert_equals(storage.key(0), 'b', 'keys in the order they were set')
    storage.removeItem('b')
    assert_equals(storage.length, 1)
    storage.clear()
    assert_equals(storage.length, 0)
  }, `${name} sets, gets, removes and clears items`)
}

test(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('kept', 'local')
  assert_equals(sessionStorage.getItem('kept'), null)
  localStorage.clear()
}, 'localStorage and sessionStorage are apart')
