import { natives } from './natives.js'

// `import` in scripts: the modules that code imports statically run before
// it, one after the other, as ES modules do, and PaperScript compiles its
// `import … from 'specifier'` into calls to `importModule()`, which give it
// their exports. A specifier resolves against the URL of the importing code
// (the script's for its own imports), and each module runs in the script's
// scope. A `.pjs` module is PaperScript, with operator overloading, any other
// plain JavaScript, unless the import says which with `with { type:
// 'paperscript' }` or `with { type: 'javascript' }`. Each module runs once per
// script, per kind; a cycle throws. The app reads the modules, from files or
// the web, with `readModule(url)`. Everything stays synchronous, unless the
// app's `evaluate()` or a module's top-level await gives a promise.

// The modules of each script, by its scope, then by URL and kind: their
// exports, or a promise of them while they load.
const modulesByScope = new WeakMap()

// What `PaperScript.execute()` takes for code at `url`, in `scope`:
export function getOptions(scope, url, isPaperScript, handlerNames) {
  return {
    url,
    // The modules that code imports statically have run by then, so this
    // finds them, and loads those of dynamic `import()`s:
    importModule: (specifier, importer, attributes) =>
      loadModule(scope, specifier, importer, attributes, new Set()),
    evaluate: natives.evaluate,
    handlerNames,
    paperFeatures: isPaperScript ? undefined : { operatorOverloading: false }
  }
}

// Runs the modules that `compiled`, the code at `importer`, imports, one
// after the other: once they have, or a promise of it. `loading` has the keys
// of the code on the way to them, the importer's included, to tell cycles.
export function loadImports(scope, compiled, importer, loading) {
  let result
  for (const { specifier, attributes } of compiled.imports) {
    result = then(result, () =>
      loadModule(scope, specifier, importer, attributes, loading)
    )
  }
  return result
}

// The key of the code at `url` among the modules of its script:
export function getKey(url, isPaperScript) {
  return `${isPaperScript ? 'paperscript' : 'javascript'} ${url}`
}

// Calls `callback` with `value`, or once a promise of it resolves:
export function then(value, callback) {
  return typeof value?.then === 'function'
    ? value.then(callback)
    : callback(value)
}

// Forgets the modules of the script in `scope`, as it stops:
export function clearModules(scope) {
  modulesByScope.delete(scope)
}

function loadModule(scope, specifier, importer, attributes, loading) {
  const fail = message => {
    throw new Error(`import '${specifier}': ${message}`)
  }
  let url
  try {
    url = new URL(specifier, importer || undefined)
  } catch {
    fail('it names no file the script can find')
  }
  const type = attributes?.type
  if (type != null && type !== 'paperscript' && type !== 'javascript') {
    throw new TypeError(
      `import '${specifier}': '${type}' isn't a type of module`
    )
  }
  const isPaperScript = type
    ? type === 'paperscript'
    : /\.pjs$/i.test(url.pathname)
  const key = getKey(url.href, isPaperScript)
  if (loading.has(key)) {
    fail('it imports itself, through its imports')
  }
  let modules = modulesByScope.get(scope)
  if (!modules) {
    modules = new Map()
    modulesByScope.set(scope, modules)
  }
  if (modules.has(key)) {
    return modules.get(key)
  }
  if (/^https?:$/.test(url.protocol)) natives.print(`import ${url.href}`)
  let source
  try {
    source = natives.readModule(url.href)
  } catch (err) {
    fail(err.message)
  }
  const options = getOptions(scope, url.href, isPaperScript)
  const compiled = scope.PaperScript.compile(source, options)
  const exports = then(
    loadImports(scope, compiled, url.href, new Set(loading).add(key)),
    () => scope.PaperScript.execute(compiled, scope, options)
  )
  // A module that failed loads again the next time it's imported:
  modules.set(
    key,
    typeof exports?.then === 'function'
      ? exports.then(
          exports => {
            modules.set(key, exports)
            return exports
          },
          err => {
            modules.delete(key)
            throw err
          }
        )
      : exports
  )
  return modules.get(key)
}
