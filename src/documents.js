import { natives } from './natives.js'
import { getHandlePath } from './file-system.js'
import { LocalFile } from './local-file.js'

// The app's documents as Paper.js projects, Scriptographer 2.9's `Document`:
// the app keeps one project for each open document in `paper.projects`, and
// answers for them through `natives.documents`. A project of a script's own,
// `new Project()`, is none of them.
export function setupDocuments({ Project, Size }) {
  const { documents } = natives

  Object.defineProperties(Project, {
    exportFormats: {
      get: () => JSON.parse(documents.getExportFormats()),
      configurable: true
    }
  })

  // The new document comes to the front, as File › Open and File › New bring
  // it, unless `activate: false` opens it behind the active one, as the option
  // of Paper.js's `new Project()` does:
  Object.assign(Project, {
    async open(file, { activate = true } = {}) {
      return documents.open(getPath(file), activate)
    },

    async create(size, { activate = true } = {}) {
      const { width, height } = size ? new Size(size) : {}
      return documents.create(width, height, activate)
    }
  })

  Object.defineProperties(Project.prototype, {
    file: {
      get() {
        const path = documents.getPath(this)
        return path ? new LocalFile(path) : null
      },
      configurable: true
    },

    name: {
      get() {
        return documents.getName(this)
      },
      configurable: true
    },

    modified: {
      get() {
        return documents.isModified(this)
      },
      configurable: true
    }
  })

  Object.assign(Project.prototype, {
    async save(file) {
      checkDocument(this)
      const path = file ? getPath(file) : this.file?.path
      if (path) {
        await documents.save(this, path)
      } else {
        throw new TypeError(`Unable to save '${this.name}' without a file.`)
      }
    },

    async export(file, { format } = {}) {
      checkDocument(this)
      const path = getPath(file)
      const extension = path.match(/\.([^./]+)$/)?.[1].toLowerCase()
      const entry = Project.exportFormats.find(entry =>
        format ? entry.format === format : entry.extensions.includes(extension)
      )
      if (entry) {
        await documents.export(this, path, entry.format)
      } else {
        throw new TypeError(`Unknown export format: '${format ?? extension}'.`)
      }
    },

    async show() {
      checkDocument(this)
      await documents.show(this)
    },

    async close({ discard = false } = {}) {
      checkDocument(this)
      if (discard || !this.modified) {
        await documents.close(this)
      } else {
        throw new Error(
          `Unable to close '${this.name}': it has unsaved changes.`
        )
      }
    }
  })
}

// Projects of a script's own have no name, as they're no document of the app:
export function checkDocument(project) {
  if (!project.name) {
    throw new TypeError('Invalid project: not a document of the app.')
  }
}

// The path of a `LocalFile`, a file handle, or a path, relative to the script's
// folder, which may not exist yet:
function getPath(file) {
  const path =
    file instanceof LocalFile
      ? file.path
      : typeof file === 'string'
        ? natives.fs.path(file)
        : getHandlePath(file)
  if (path) return path
  throw new TypeError(`Invalid file: '${file}'.`)
}
