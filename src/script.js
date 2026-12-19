import { inject } from './define.js'
import { LocalFile } from './local-file.js'
import {
  clearModules,
  getKey,
  getOptions,
  loadImports,
  then
} from './modules.js'
import { closePalettes, createPalette, hasPalettes } from './palette.js'
import { clearTimers, createTimers, hasTimers } from './timers.js'

// Each script runs in a scope of its own, which holds what the script has of
// its own in place of the realm's: `script`, `Palette`, its timers and the
// handlers it exports. So a realm can run several scripts, and stop each one
// on its own.

// The scope's `script`: its file and folder as `LocalFile`s (`null` without
// one, as on the web, or for the console), and `preferences`, as it last left
// them. They're kept as Paper.js serializes them, so they come back as Colors,
// Points…
export function setScript(scope, file, directory, preferences) {
  inject(
    scope,
    {
      script: {
        file: file ? new LocalFile(file) : null,
        directory: directory ? new LocalFile(directory) : null,
        preferences: preferences ? paper.importJSON(preferences) : {}
      }
    },
    { enumerable: true }
  )
}

// What the runtime keeps of `script.preferences`, as JSON, once the script's
// work is done, or `null` without any.
export function getPreferences(scope) {
  const preferences = scope.script?.preferences
  return preferences ? paper.exportJSON(preferences) : null
}

// The handlers scripts export, which the runtime calls: as the app starts
// and quits, as the script stops, as the app comes to the front or leaves
// it, and as the user asks for the tool's options.
const handlerNames = [
  'onStartup',
  'onShutdown',
  'onStop',
  'onAppActivate',
  'onAppDeactivate',
  'onEditOptions'
]
// What each script has of its own, by its scope: the handlers it exports, the
// listeners of its `onFrame` and `onResize` by type, with the view they're on,
// and how many of its runs still await at the top level.
const scripts = new WeakMap()

// Runs the script's PaperScript, at `url`, in its scope, once the modules it
// imports have, and keeps the handlers it exports, with those of earlier runs
// in the scope, as the console has them. One with top-level await, or that
// the app evaluates or imports asynchronously, exports them once it's done:
// then it returns a promise of that, and the app decides what its failure
// means. A script stopped by then doesn't run, or keep its handlers.
export function executeScript(scope, source, url) {
  let script = scripts.get(scope)
  if (!script) {
    script = { handlers: {}, listeners: {}, awaiting: 0 }
    scripts.set(scope, script)
    // Scripts see the scope's own members ahead of the realm's:
    inject(
      scope,
      { Palette: createPalette(scope), ...createTimers(scope) },
      { enumerable: true }
    )
  }
  const options = getOptions(scope, url, true, handlerNames)
  const compiled = scope.PaperScript.compile(source, options)
  const isRunning = () => scripts.get(scope) === script
  const exported = then(
    loadImports(scope, compiled, url, new Set([getKey(url, true)])),
    () => isRunning() && scope.PaperScript.execute(compiled, scope, options)
  )
  if (typeof exported?.then === 'function') {
    script.awaiting++
    return exported
      .then(exported => isRunning() && keepHandlers(scope, script, exported))
      .finally(() => script.awaiting--)
  }
  keepHandlers(scope, script, exported)
}

function keepHandlers(scope, script, exported) {
  Object.assign(script.handlers, exported)
  // `execute()` sets the view's `onFrame` and `onResize`, one for all scopes
  // sharing the view: each script's become listeners of its own, which run in
  // its scope and replace those of its earlier runs.
  const { view } = scope
  const { listeners } = script
  for (const [name, type] of [
    ['onFrame', 'frame'],
    ['onResize', 'resize']
  ]) {
    const handler = exported?.[name]
    if (handler) {
      view[name] = null
      if (listeners[type]) {
        listeners[type].view.off(type, listeners[type].listener)
      }
      const listener = function (event) {
        scope.activate()
        return handler.call(this, event)
      }
      listeners[type] = { view, listener }
      view.on(type, listener)
    }
  }
}

// Calls the handler the script in `scope` exported: whether it has it.
export function callHandler(scope, name) {
  const handler = scripts.get(scope)?.handlers[name]
  if (typeof handler === 'function') {
    scope.activate()
    handler()
    return true
  }
  return false
}

// Whether the script in `scope` has work left of its own: a tool, `onFrame`
// or `onResize` on a view that's still there, palettes, timers, or a run that
// still awaits. Once it has none, and nothing it opened through the realm is
// left, the app ends it.
export function keepsRunning(scope) {
  const script = scripts.get(scope)
  return (
    !!script && (
      script.awaiting > 0 ||
      scope.tools.length > 0 ||
      // A view removed with its project has no project:
      Object.values(script.listeners).some(({ view }) => view.project) ||
      hasPalettes(scope) ||
      hasTimers(scope)
    )
  )
}

// Stops the script in `scope`: calls its `onStop`, then removes its tools,
// palettes, timers, `onFrame` and `onResize`, and forgets its handlers and
// modules, so that running it again starts it anew. What it opened through
// the realm, requests, sockets, workers and listeners, ends with the realm.
export function stopScript(scope) {
  try {
    callHandler(scope, 'onStop')
  } finally {
    clearTimers(scope)
    closePalettes(scope)
    for (const tool of [...scope.tools]) tool.remove()
    for (const [type, { view, listener }] of Object.entries(
      scripts.get(scope)?.listeners ?? {}
    )) {
      view.off(type, listener)
    }
    scripts.delete(scope)
    clearModules(scope)
  }
}
