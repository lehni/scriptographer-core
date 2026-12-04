// The script's private files (navigator.storage), Blob and File.

promise_test(async t => {
  const root = await navigator.storage.getDirectory()
  const folder = await root.getDirectoryHandle('contract', { create: true })
  const handle = await folder.getFileHandle('note.txt', { create: true })
  const writable = await handle.createWritable()
  await writable.write('Hello')
  await writable.write(new Uint8Array([33]))
  await writable.close()
  const file = await handle.getFile()
  assert_equals(file.name, 'note.txt')
  assert_equals(await file.text(), 'Hello!')
  const names = []
  for await (const [name] of folder.entries()) names.push(name)
  assert_array_equals(names, ['note.txt'])
  await root.removeEntry('contract', { recursive: true })
  await promise_rejects_dom(
    t,
    'NotFoundError',
    root.getDirectoryHandle('contract')
  )
}, 'navigator.storage makes, writes, reads, lists and removes files')

promise_test(async () => {
  const blob = new Blob(['ab', new Uint8Array([99])], { type: 'text/plain' })
  assert_equals(blob.size, 3)
  assert_equals(blob.type, 'text/plain')
  assert_equals(await blob.text(), 'abc')
  assert_equals(await blob.slice(1, 2).text(), 'b')
  assert_array_equals(
    Array.from(new Uint8Array(await blob.arrayBuffer())),
    [97, 98, 99]
  )
  const file = new File([blob], 'a.txt', { lastModified: 1 })
  assert_equals(file.name, 'a.txt')
  assert_equals(file.lastModified, 1)
}, 'Blob and File keep their bytes, type and name')

promise_test(async () => {
  const chunks = []
  const reader = new Blob(['stream']).stream().getReader()
  for (let r; !(r = await reader.read()).done;) chunks.push(...r.value)
  assert_equals(new TextDecoder().decode(new Uint8Array(chunks)), 'stream')
}, 'Blob.stream() gives its bytes')
