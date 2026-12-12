import {
  findDefinition,
  flattenComponents,
  getComponents,
  getValue
} from './dialog.js'
import { defineInterfaces } from './define.js'
import { drawScaled, getPixels } from './overlay.js'

// Scriptographer's `Palette`: `new Palette(title, components, values)` is a
// panel that stays open while the script runs, with the same components as
// `Dialog.prompt()`. What the user changes goes into `values` and calls the
// component's `onChange(value)`, then the palette's `onChange(component)`; a
// button calls its `onClick()`, and a menu entry, in the palette's menu, its
// `onSelect()`. What the script changes in `values` or in the components shows
// in the panel.

// The open palettes by their numbers, with the scope of the script that opened
// them, what was last reported of them, and the state of their canvas
// components by name: their sizes, canvases and whether the pointer is down.
const palettes = new Map()
let lastId = 0

export class Palette {
  // The components as defined, for `reset()`:
  #defaults

  constructor(title = '', components, values) {
    if (!components || typeof components !== 'object') {
      throw new TypeError('Invalid components: they must be an object.')
    }
    this.title = String(title)
    this.components = components
    this.values = values && typeof values === 'object' ? values : {}
    // `values` holds every component's value from the start:
    for (const component of flattenComponents(
      getComponents(components, this.values)
    )) {
      if (this.values[component.name] === undefined) {
        this.values[component.name] = getValue(component, component.value)
      }
      if (component.type === 'canvas') {
        // A new `revision` tells the app to take the canvas again:
        const definition = findDefinition(components, component.name)
        definition.draw = () => {
          definition.revision = (definition.revision ?? 0) + 1
        }
      }
    }
    this.#defaults = flattenComponents(getComponents(components))
    palettes.set(++lastId, {
      palette: this,
      scope: null,
      reported: '',
      canvases: new Map()
    })
  }

  // Every component's value back to the one it was defined with.
  reset() {
    for (const component of this.#defaults) {
      const value = getValue(component, component.value)
      this.values[component.name] = value
      // Handlers read a component's value from its definition:
      findDefinition(this.components, component.name).value = value
    }
  }
}

defineInterfaces(Palette)

// The `Palette` of the script in `scope`, whose palettes are the script's:
export function createPalette(scope) {
  const Base = Palette
  return class Palette extends Base {
    constructor(...args) {
      super(...args)
      // The entry that `super()` just added:
      palettes.get(lastId).scope = scope
    }
  }
}

// The palettes of the script in `scope` that are new or changed since the
// last call, as the app shows them: `{ id, title, components }`.
export function takePalettes(scope) {
  const changed = []
  for (const [id, entry] of getEntries(scope)) {
    const state = getState(id, entry.palette)
    const text = JSON.stringify(state)
    if (entry.reported !== text) {
      entry.reported = text
      changed.push(state)
    }
  }
  return changed
}

export function hasPalettes(scope) {
  return getEntries(scope).length > 0
}

// Forgets the palettes of the script in `scope`, as it stops: the app closes
// what it shows of them.
export function closePalettes(scope) {
  for (const [id] of getEntries(scope)) palettes.delete(id)
}

// What the user did in palette `id` of the script in `scope`: `change` a
// component's value, `collapse` a group or open it, `click` a button or menu
// entry, or `close` it. The app tells a canvas component's size with `resize`,
// and the pointer in it with `pointer`.
export function handlePaletteEvent(scope, id, type, name, value) {
  const entry = palettes.get(id)
  if (entry?.scope === scope) {
    const { palette } = entry
    scope.activate()
    const { components, values } = palette
    const definition = findDefinition(components, name)
    if (type === 'change') {
      const component = flattenComponents(
        getComponents(components, values)
      ).find(component => component.name === name)
      if (component) {
        value = getValue(component, value)
        values[name] = value
        // The user's value is the same for all that a mixed one stood for:
        if (definition.mixed) definition.mixed = false
        // The panel shows this value already: only what the handlers change
        // goes back.
        entry.reported = JSON.stringify(getState(id, palette))
        // Handlers get the component with its name and value, as
        // Scriptographer's had them:
        definition.name = name
        definition.value = value
        call(definition, 'onChange', value)
        call(palette, 'onChange', definition)
      }
    } else if (type === 'collapse') {
      definition.collapsed = value
      entry.reported = JSON.stringify(getState(id, palette))
    } else if (type === 'resize') {
      const { width, height, pixelRatio } = value
      entry.canvases.set(name, {
        ...entry.canvases.get(name),
        width,
        height,
        pixelRatio
      })
    } else if (type === 'pointer') {
      const state = entry.canvases.get(name) ?? {}
      const { x, y, modifiers, count } = value
      // A move with the button down is a drag:
      const pointerType =
        value.type === 'move' && state.isPressed ? 'drag' : value.type
      state.isPressed = value.type === 'down' || pointerType === 'drag'
      entry.canvases.set(name, state)
      call(definition, 'onPointer', {
        type: pointerType,
        point: new paper.Point(x, y),
        modifiers,
        count
      })
    } else if (type === 'click') {
      call(definition, 'onClick')
      call(definition, 'onSelect')
    } else if (type === 'close') {
      palettes.delete(id)
      call(palette, 'onClose')
    }
  }
}

// What the canvas component `name` of palette `id` draws at the size the app
// last told, as `getPixels()` gives it; null before the app told its size.
export function takeCanvas(scope, id, name) {
  const entry = palettes.get(id)
  const state = entry?.scope === scope ? entry.canvases.get(name) : null
  if (state?.width) {
    const { width, height, pixelRatio } = state
    const definition = findDefinition(entry.palette.components, name)
    scope.activate()
    state.canvas = drawScaled(
      state.canvas,
      width,
      height,
      pixelRatio,
      context =>
        call(definition, 'onDraw', {
          context,
          size: new paper.Size(width, height),
          pixelRatio
        })
    )
    return getPixels(state.canvas)
  } else {
    return null
  }
}

function getEntries(scope) {
  return [...palettes].filter(([, entry]) => entry.scope === scope)
}

function getState(id, palette) {
  const { title, components, values } = palette
  return { id, title, components: getComponents(components, values) }
}

function call(owner, name, ...args) {
  if (typeof owner?.[name] === 'function') owner[name](...args)
}
