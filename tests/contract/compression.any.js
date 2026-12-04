// CompressionStream and DecompressionStream.

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream))
  return new Uint8Array(await out.arrayBuffer())
}

for (const format of ['gzip', 'deflate', 'deflate-raw']) {
  promise_test(async () => {
    const text = 'Scriptographer '.repeat(100)
    const compressed = await pipe(
      new TextEncoder().encode(text),
      new CompressionStream(format)
    )
    assert_less_than(compressed.length, text.length)
    const restored = await pipe(compressed, new DecompressionStream(format))
    assert_equals(new TextDecoder().decode(restored), text)
  }, `${format} compresses and decompresses`)
}

promise_test(async t => {
  await promise_rejects_js(
    t,
    TypeError,
    pipe(new Uint8Array([1, 2, 3, 4]), new DecompressionStream('gzip'))
  )
}, 'Decompressing bad data fails with a TypeError')
