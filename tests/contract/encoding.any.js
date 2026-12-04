// Encoding, base64, random values and structured cloning.

test(() => {
  const bytes = new TextEncoder().encode('Grüße €')
  assert_array_equals(
    Array.from(bytes),
    [71, 114, 195, 188, 195, 159, 101, 32, 226, 130, 172]
  )
  assert_equals(new TextDecoder().decode(bytes), 'Grüße €')
}, 'TextEncoder and TextDecoder round-trip UTF-8')

test(() => {
  assert_equals(
    new TextDecoder().decode(new Uint8Array([0x61, 0xff, 0x62])),
    'a�b'
  )
  assert_throws_js(TypeError, () =>
    new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([0xff]))
  )
}, 'Invalid UTF-8 decodes as U+FFFD, or throws when fatal')

test(() => {
  assert_equals(
    new TextDecoder('utf-16le').decode(new Uint8Array([0x68, 0, 0x69, 0])),
    'hi'
  )
}, 'TextDecoder decodes UTF-16LE')

test(() => {
  assert_equals(btoa('Scriptographer'), 'U2NyaXB0b2dyYXBoZXI=')
  assert_equals(atob('U2NyaXB0b2dyYXBoZXI='), 'Scriptographer')
  assert_throws_dom('InvalidCharacterError', () => btoa('€'))
}, 'btoa() and atob()')

test(() => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  assert_true(bytes.some(b => b !== 0))
  assert_regexp_match(
    crypto.randomUUID(),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  )
}, 'crypto.getRandomValues() and randomUUID()')

test(() => {
  const shared = { name: 'shared' }
  const value = {
    date: new Date(0),
    map: new Map([[1, shared]]),
    set: new Set([shared]),
    bytes: new Uint8Array([1, 2]),
    regexp: /a/g
  }
  value.self = value
  const copy = structuredClone(value)
  assert_not_equals(copy, value)
  assert_equals(copy.self, copy)
  assert_equals(copy.date.getTime(), 0)
  assert_equals(copy.map.get(1), [...copy.set][0])
  assert_array_equals(Array.from(copy.bytes), [1, 2])
  assert_equals(copy.regexp.flags, 'g')
}, 'structuredClone() keeps types, shared objects and cycles')

test(() => {
  assert_throws_dom('DataCloneError', () => structuredClone(() => {}))
  assert_throws_dom('DataCloneError', () => structuredClone(Symbol('s')))
}, 'structuredClone() refuses functions and symbols')

test(() => {
  const error = structuredClone(new RangeError('out'))
  assert_true(error instanceof RangeError)
  assert_equals(error.message, 'out')
}, 'structuredClone() keeps errors')
