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
    // Apps that evaluate scripts under other names, such as blobs, give their
    // URLs, and the frames they give none for aren't the scripts':
    const { getScriptURL } = natives
    const frames = []
    for (const frame of lines) {
      const file = getFile(frame)
      if (file && getScriptURL) {
        const url = getScriptURL(file)
        if (url) frames.push(frame.replace(file, url))
      } else if (file && getFolder(file) !== runtimeFolder) {
        frames.push(frame)
      }
    }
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
