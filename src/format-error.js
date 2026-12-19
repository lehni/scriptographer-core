import { natives } from './natives.js'

// The error with the frames of its stack in the scripts, as V8 and
// JavaScriptCore write them. The runtime's own frames are left out: those in
// the folder of this bundle, which the runtimes keep Paper.js and their own
// code in, and those without a file, of native code and code the runtimes
// evaluate. A parse error, which PaperScript gives the script's place in its
// message, has the parser's frames only, wherever the runtime keeps it.
export function formatError(err) {
  const text = String(err)
  const stack = err?.stack
  const isParseError = err instanceof SyntaxError && 'loc' in err
  if (typeof stack === 'string' && !isParseError) {
    // V8's stack starts with the error, JavaScriptCore's with its first frame:
    const lines = (
      stack.startsWith(text) ? stack.slice(text.length) : stack
    ).split('\n')
    const frames = lines.flatMap(frame => {
      const file = getFile(frame)
      // Apps that evaluate scripts under other names, such as blobs, give
      // their URLs:
      const url = file && natives.getScriptURL?.(file)
      return !file || getFolder(file) === runtimeFolder
        ? []
        : [url ? frame.replace(file, url) : frame]
    })
    return [text, ...frames].join('\n')
  } else {
    return text
  }
}

// The file of a frame, `at name (file:line:column)` or `name@file:line:column`,
// as a URL:
function getFile(frame) {
  return frame.match(/([a-z][\w+.-]*:[^\s()@]+):\d+:\d+\)?$/i)?.[1]
}

function getFolder(file) {
  return file.slice(0, file.lastIndexOf('/') + 1)
}

const runtimeFile = new Error().stack?.split('\n').map(getFile).find(Boolean)
const runtimeFolder = runtimeFile ? getFolder(runtimeFile) : null
