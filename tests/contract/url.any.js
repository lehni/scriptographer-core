// URL and URLSearchParams, as scripts use them; the web-platform-tests cover the rest.

test(() => {
  const url = new URL('../b/c?x=1#h', 'https://user@example.org:8080/a/d')
  assert_equals(url.href, 'https://user@example.org:8080/b/c?x=1#h')
  assert_equals(url.origin, 'https://example.org:8080')
  assert_equals(url.pathname, '/b/c')
  url.searchParams.append('y', 'a b')
  assert_equals(url.search, '?x=1&y=a+b')
  url.hash = ''
  assert_equals(url.href, 'https://user@example.org:8080/b/c?x=1&y=a+b')
}, 'URL resolves, parses and changes its parts')

test(() => {
  assert_throws_js(TypeError, () => new URL('not a url'))
  assert_false(URL.canParse('not a url'))
}, 'URL refuses what does not parse')

test(() => {
  const params = new URLSearchParams('a=1&b=2&a=3')
  assert_array_equals(params.getAll('a'), ['1', '3'])
  params.sort()
  assert_equals(params.toString(), 'a=1&a=3&b=2')
}, 'URLSearchParams')
