import { natives } from './natives.js'
import { checkDocument } from './documents.js'

// The artboards of the app's documents, Scriptographer 2.9's `Artboard`:
// live objects that read the app's artboard of their id at each access, through
// `natives.artboards`.
export function setupArtboards({ Project, Rectangle }) {
  const { artboards } = natives

  const getEntries = project =>
    project.name ? JSON.parse(artboards.get(project)) : []

  class Artboard {
    constructor(project, id) {
      this.project = project
      this._id = id
    }

    _getEntry(entries = getEntries(this.project)) {
      const entry = entries.find(({ id }) => id === this._id)
      if (entry) return entry
      throw new TypeError('Invalid artboard: it was removed.')
    }

    get index() {
      const entries = getEntries(this.project)
      return entries.indexOf(this._getEntry(entries))
    }

    get name() {
      return this._getEntry().name
    }

    set name(name) {
      this._getEntry()
      artboards.set(this.project, this._id, JSON.stringify({ name }))
    }

    get bounds() {
      return new Rectangle(this._getEntry().bounds)
    }

    set bounds(bounds) {
      const { name, locked } = this._getEntry()
      if (locked) {
        throw new Error(`Unable to move '${name}': it is locked.`)
      }
      const { x, y, width, height } = new Rectangle(bounds)
      artboards.set(
        this.project,
        this._id,
        JSON.stringify({ bounds: { x, y, width, height } })
      )
    }

    get locked() {
      return this._getEntry().locked
    }

    remove() {
      const entries = getEntries(this.project)
      const { name, locked } = this._getEntry(entries)
      if (locked) {
        throw new Error(`Unable to remove '${name}': it is locked.`)
      } else if (entries.length === 1) {
        throw new Error(
          `Unable to remove '${name}': a document keeps one artboard.`
        )
      }
      artboards.remove(this.project, this._id)
    }
  }

  Object.defineProperties(Project.prototype, {
    artboards: {
      get() {
        return getEntries(this).map(({ id }) => new Artboard(this, id))
      },
      configurable: true
    },

    activeArtboard: {
      get() {
        return this.name
          ? new Artboard(this, artboards.getActive(this))
          : null
      },
      set(artboard) {
        if (artboard instanceof Artboard && artboard.project === this) {
          artboard._getEntry()
          artboards.setActive(this, artboard._id)
        } else {
          throw new TypeError(`Invalid artboard: '${artboard}'.`)
        }
      },
      configurable: true
    }
  })

  Object.assign(Project.prototype, {
    addArtboard({ bounds, name = '' }) {
      checkDocument(this)
      const { x, y, width, height } = new Rectangle(bounds)
      const id = artboards.add(
        this,
        JSON.stringify({ name, bounds: { x, y, width, height } })
      )
      return new Artboard(this, id)
    }
  })
}
