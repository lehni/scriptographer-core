import { natives } from './natives.js'
import { checkDocument } from './documents.js'

// The swatches of the app's documents, Scriptographer 2.9's `Swatch`: their
// swatch and pattern definitions in the order of the app's swatches, through
// `natives.swatches`.
export function setupSwatches({
  Project,
  SwatchDefinition,
  PatternDefinition
}) {
  const { swatches } = natives

  Object.defineProperties(Project.prototype, {
    swatches: {
      get() {
        if (this.name) {
          const definitionsByKey = new Map(
            [...this.swatchDefinitions, ...this.patternDefinitions].map(
              definition => [definition.key, definition]
            )
          )
          return JSON.parse(swatches.getKeys(this)).map(key =>
            definitionsByKey.get(key)
          )
        } else {
          return []
        }
      },
      configurable: true
    }
  })

  Object.assign(Project.prototype, {
    addSwatch(definition, { group = null, global, spot } = {}) {
      checkDocument(this)
      if (definition.key != null) {
        throw new Error(
          `Unable to add '${definition.name}': it is a swatch already.`
        )
      }
      if (definition instanceof SwatchDefinition) {
        definition.global = global ?? definition.global
        definition.spot = spot ?? definition.spot
      }
      swatches.add(this, definition, group)
      return definition
    }
  })

  for (const { prototype } of [SwatchDefinition, PatternDefinition]) {
    Object.defineProperties(prototype, {
      group: {
        get() {
          return this.key != null
            ? swatches.getGroup(this.project, this.key)
            : null
        },
        configurable: true
      }
    })

    Object.assign(prototype, {
      remove() {
        if (this.key != null) {
          // The colors that refer to the swatch keep its color, as the app's
          // art does when its swatch goes:
          this._unlink?.()
          swatches.remove(this.project, this.key)
        } else {
          throw new Error(`Unable to remove '${this.name}': it is no swatch.`)
        }
      }
    })
  }
}
