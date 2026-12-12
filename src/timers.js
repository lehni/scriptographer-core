// A script's own timers, over the realm's: each callback runs in the script's
// scope, and the script's stop ends those still waiting, also in a realm that
// runs several scripts.

// The ids of the timers waiting, by scope, by what clears them: timeouts and
// intervals share their numbers, animation frames have their own.
const timersByScope = new WeakMap()

export function createTimers(scope) {
  const timers = { clearTimeout: new Set(), cancelAnimationFrame: new Set() }
  timersByScope.set(scope, timers)
  const start = (set, clear, isRepeating, callback, ...args) => {
    if (typeof callback === 'function') {
      const ids = timers[clear]
      const id = globalThis[set](
        (...values) => {
          if (!isRepeating) ids.delete(id)
          scope.activate()
          callback(...values)
        },
        ...args
      )
      ids.add(id)
      return id
    } else {
      // What isn't a function goes to the realm's, which throws:
      return globalThis[set](callback, ...args)
    }
  }
  const end = (clear, id) => {
    timers[clear].delete(id)
    globalThis[clear](id)
  }
  return {
    setTimeout: (callback, ...args) =>
      start('setTimeout', 'clearTimeout', false, callback, ...args),
    setInterval: (callback, ...args) =>
      start('setInterval', 'clearTimeout', true, callback, ...args),
    requestAnimationFrame: callback =>
      start('requestAnimationFrame', 'cancelAnimationFrame', false, callback),
    clearTimeout: id => end('clearTimeout', id),
    clearInterval: id => end('clearTimeout', id),
    cancelAnimationFrame: id => end('cancelAnimationFrame', id)
  }
}

export function hasTimers(scope) {
  const timers = timersByScope.get(scope)
  return !!timers && Object.values(timers).some(ids => ids.size > 0)
}

export function clearTimers(scope) {
  const timers = timersByScope.get(scope)
  if (timers) {
    for (const [clear, ids] of Object.entries(timers)) {
      for (const id of ids) globalThis[clear](id)
      ids.clear()
    }
  }
}
