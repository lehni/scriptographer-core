# The natives

What an app gives the bundle, `globalThis.__scriptographer`, which the bundle takes off the global object as it loads (`src/natives.js`), and what the bundle adds to it for the app to call. Both apps implement this contract: VectorCraft in Rust (`crates/scriptographer/src`), Glyphs in Objective-C (`scriptographer-glyphs/src`).

Errors are the realm's: `TypeError`, `RangeError`, or a `DOMException` of the name given. Bytes are `Uint8Array`s. "Delivered" means on the script's next turn, as a unit of its work.

## Loading

1. `self` is the global object, `navigator` has `userAgent`, `language`, `languages` and `hardwareConcurrency`.
2. acorn (`self.acorn`, which PaperScript prefers), then `vendor/paper-hosted.js`.
3. `__scriptographer`, then `dist/scriptographer.js`.
4. The runtime's own globals, after the bundle: `setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `requestAnimationFrame`, `cancelAnimationFrame`, and `structuredClone` (see Clone).
5. Per script, in the scope it runs in: `setScript(scope, file, directory, preferences)`, which gives it `script` (see below), and per realm `setLocation(href)`, the script's file URL.

Scripts run through the bundle's `executeScript(scope, source, url)`, with `url` the script's file URL (or a name, for code without a file), which loads what they `import` (see Modules) and keeps the handlers they export, `onStartup`, `onShutdown`, `onStop`, `onAppActivate`, `onAppDeactivate` and `onEditOptions`; the app calls them with `callHandler(scope, name)`. When the script awaits at the top level, or the app's `evaluate()` gives its code or that of a module later, `executeScript` returns a Promise that settles once it's done, and rejects with its failure; a script stopped by then doesn't run. Each script runs in a scope of its own (see Running).

## Required as the bundle loads

- `print(text)`: one console line, indented already.
- `canvas.properties`, `canvas.release`.

## Core

- `now()`: milliseconds since the realm started.
- `random(length)`: that many random bytes, 65536 at most.
- `readModule(url)`: the text of the module at a `file:`, `http:` or `https:` URL, synchronously, as `import` needs it; downloads may come from the app's cache. Throws when it can't.
- `evaluate(source, url)`, optional: what `source` evaluates to as a script of `url`, or a Promise of it, as a browser loads a script, so that stack traces name the scripts' code in their files.
- `getScriptURL(file)`, optional: the URL of the script whose code an engine names `file` in its stack traces, for errors to name it: the script's own URL, or the one of a blob the app evaluated it as; `undefined` for other files, whose frames errors then leave out.
- `encoding.encode(text)`: UTF-8. `encoding.decode(bytes, fatal)`: UTF-8 as browsers decode it, invalid sequences as U+FFFD, or `null` when `fatal`.
- `ask(question)`, synchronous; it may return a Promise:
  - `{ type: 'alert' | 'confirm', title, message }`: `true` for OK, `false`/`null` otherwise.
  - `{ type: 'prompt', title, components }`: the values by name, or `null`. See Components; a prompt's groups give their components' values by name too, and it has no `canvas`, as no script runs while it shows.
  - `{ type: 'clipboardRead' }`: `{ text }`. `{ type: 'clipboardWrite', text }`.
  - `{ type: 'openFile' | 'openFiles' | 'saveFile' | 'chooseDirectory', path, filters }`: a path, paths, or `null`. `path` is where the picker starts, `filters` `[description, extensions]`, one without extensions showing all.

## Storage

`storage.getItem(session, key)` (`null` when missing), `setItem(session, key, value)`, `removeItem(session, key)`, `clear(session)`, `keys(session)`, in the order items were set. `session` is `sessionStorage`; `localStorage` is kept per script file.

## Files (optional: enables `LocalFile`, the file pickers, `navigator.storage` and `file:` fetches)

By path; a relative path is from the script's folder.

- `fs.path(...parts)`, `fs.info(path)`: `{ name, parent, extension, exists, isDirectory, size, lastModified }`.
- `fs.fromURL(url)`: a `file:` URL's path, else a `TypeError`.
- `fs.read(path)`, `fs.write(path, bytes, append)`, `fs.list(path)` (sorted paths), `fs.makeDirectory(path, recursive)`, `fs.remove(path, recursive)`, `fs.rename(path, nameOrPath)` (a name renames in place; gives the new path), `fs.copy(from, to)`, `fs.relative(directory, path)` (the names down to it, or `null`).
- `fs.userDirectory(name)`: `desktop`, `documents`, `downloads`, `music`, `pictures`, `videos`.
- `fs.privateDirectory()`: the script's own folder, made when missing; `null` without one. `fs.usage()`: its bytes, files and `localStorage`.
- Failures: `NotFoundError`, `NotAllowedError`, `InvalidModificationError` (writes) or `NotReadableError` (reads).

## Network and the rest (each delivers through a callback; open ones keep the script running)

- `fetch.request(method, url, headers, body, follow, receive)`: a number. `receive` gets the head `{ status, statusText, url, redirected, headers }`, then the body as bytes, then `null`; a string when it failed. `fetch.cancel(number)`, also after the response ended.
- `socket.open(url, protocols, receive)`, `socket.send(number, bytesOrText)`, `socket.close(number, code, reason)`. `receive` gets `{ type: 'open', protocol }`, `{ type: 'message', data }`, `{ type: 'error', message }`, `{ type: 'close', code, reason, wasClean }`.
- `eventSource.open(url, receive)`, `eventSource.close(number)`. The stream is read as the HTML standard parses it, and connected again after the reconnection time (3000 ms, or `retry`), with `Last-Event-ID`. `receive` gets `{ state: 'open', url }`, `{ state: 'event', type, data, lastEventId }`, `{ state: 'reconnecting' }`, `{ state: 'failed', reason }`.
- `compression.open(format, decompress)`: `gzip`, `deflate`, `deflate-raw`, `brotli`. `compression.write(number, bytes)`: `[bytes, failure]`. `compression.finish(number)`: the rest, or a `TypeError` for data that didn't end. `compression.close(number)`. 512 MB at most.
- `url.parse(url[, base])`: `{ href, origin, protocol, username, password, host, hostname, port, pathname, search, hash }` as the WHATWG URL standard parses it, or `null`. `url.set(href, part, value)`: the parts once set as its setter sets it. `url.parseQuery(query)`: `[name, value]` pairs. `url.serializeQuery(pairs)`.
- `broadcast.open(name, receive)`, `broadcast.post(number, message)`, `broadcast.close(number)`: to the other channels of that name, in all of the app's scripts, as structured serialization keeps it.
- `locks.request(name, exclusive, ifAvailable, steal, receive)`: `[number, 'granted' | 'waiting' | 'unavailable']`; later `receive('granted' | 'stolen')`. `locks.release(number)`, `locks.cancel(number)`, `locks.query()`: `{ held, pending }` of `{ name, mode, clientId }`. Across all scripts; a stopped script lets go of its locks.
- `port.channel()`: two numbers. `port.post(number, message, ports, numbers, buffers)`, `port.start(number, receive)`, `port.close(number)`. A port sent in a transfer list moves to the realm that receives it, which numbers it with `makePort()`.
- `worker.start(url, name, receive)`, `worker.post(number, data, ports, numbers, buffers)`, `worker.terminate(number)`, `worker.connect(url, name, port, onError)`, and in a worker `worker.self.postMessage(data, ports, numbers, buffers)`, `worker.self.close()`, `worker.self.importScripts(...paths)`. A worker runs a classic script on a thread of its own, in a realm with the same APIs and Paper.js, but no document; `receive` gets `{ type, data, ports }` or `{ type: 'error', message }`. A shared worker is one per URL and name for all scripts.
- `effects.define(type, label, parametersJSON, interactive)`, `effects.forget(type)`: the effects a script defines (VectorCraft); `interactive` when the effect draws during the app's own interactions too, as the user drags or edits the object, and not only once they end.
- `documents.*`, optional, for `setupDocuments()`: `getName(project)` (`null` for a project that is no document), `getPath(project)` (`null` while never saved), `isModified(project)`, `getExportFormats()` (JSON `[{ format, extensions, name }]`), `open(path, activate)` and `create(width, height, activate)` (the document's project, which the app adds to `paper.projects`; no size: the app's default; in front when `activate`, else behind the active document, which stays active: an app that can't open behind switches back, maybe showing the new document briefly), `save(project, path)`, `export(project, path, format)`, `show(project)` (to the front), `close(project)` (the app removes its project). Each may return a promise.
- `artboards.*`, optional, for `setupArtboards()`, keyed by the artboard's id, a string or number the app keeps for it: `get(project)` (JSON `[{ id, name, bounds: { x, y, width, height }, locked }]` in the app's order, in project coordinates), `getActive(project)` and `setActive(project, id)`, `set(project, id, json)` (JSON `{ name }` or `{ bounds }`; `''` gives the app's default name), `add(project, json)` (JSON `{ name, bounds }`: the new artboard's id, added last), `remove(project, id)`. Sizes the app can't take throw its message.
- `swatches.*`, optional, for `setupSwatches()`, keyed as the definitions of the project's host are (`swatch/<name>`, `pattern/<name>`): `getKeys(project)` (JSON, the document's swatches in the app's order), `getGroup(project, key)` (the name of the swatch's group, `null` outside one), `add(project, definition, group)` (makes the swatch or pattern definition a swatch of the document, in the group of that name unless `null`, made when missing, and sets its `key`), `remove(project, key)` (the art that uses it keeps its color). Swatches the app can't change throw its message.
- `dom()`, optional: a linkedom window.

## Canvas

Each `OffscreenCanvas`, `ImageBitmap`, `Path2D`, `CanvasGradient` and `CanvasPattern` keeps the number of its slot; the methods of a surface or a path are called with its slot as `this`.

- `canvas.create(width, height)`: a surface, transparent black; one larger than 16384 a side or 16384²/4 pixels has none. `width()`, `height()`, `resize(width, height)` (cleared, its state reset), `clear()`, `setOpaque()` (for `alpha: false`: black, and opaque after every change).
- `canvas.encode(type, quality)`: `[bytes, mimeType]`: PNG, or JPEG (on black, quality 0.92 unless a number from 0 to 1); WebP where the app can, else PNG.
- `canvas.get(name)`, `canvas.set(name, value, paintSlot)`: the 27 `properties`. A value a property can't take changes nothing; colors are serialized as CSS Color 4 says (`#rrggbb`, `rgba(…)`, or a modern color in its own space); the font as its shorthand normalized (`bold 16px "Helvetica Neue"`).
- `canvas.methods.*`: the 2D context's: paths (points through the current transform as they're added), `fill`/`stroke`/`clip`/`isPointInPath`/`isPointInStroke` with a path slot or `null` first, `fillRect`/`strokeRect`/`clearRect`, `fillText`/`strokeText`/`measureText`, `drawImage(surfaceSlot, …3, 5 or 9 numbers)`, `getImageData` (an `ImageData`, not premultiplied), `putImageData`, transforms (`getTransform` a `DOMMatrix`), `save`/`restore`/`reset`, `setLineDash`/`getLineDash`.
- `measureText(text)`: `width`, `actualBoundingBox{Left,Right,Ascent,Descent}`, `fontBoundingBox{Ascent,Descent}`, `emHeight{Ascent,Descent}`, `{hanging,alphabetic,ideographic}Baseline`, all from the anchor `textAlign` and `textBaseline` choose, and `clusters`, a `Float64Array` of 8 numbers per grapheme cluster (UAX #29): UTF-16 start and end, left, advance, ink left and right, top and bottom.
- `canvas.pathMethods.*`: a `Path2D`'s, without a transform; `addPath(pathSlot, transform)`.
- `canvas.createGradient('linear' | 'radial' | 'conic', …numbers)`, `addColorStop(offset, color)` (`this` the paint; interpolated in Oklab once a stop is in modern syntax), `createPattern(surfaceSlot, repetition)` (null is `repeat`), `setPatternTransform(a, b, c, d, e, f)`.
- `canvas.createPath(source)`: empty for `null`, a copy of a path slot, or SVG path data up to its first error.
- `canvas.createImageBitmap(source[, sx, sy, sw, sh][, options])`: from a surface slot, an `ImageData` or image file bytes; cropped, `resizeWidth`/`resizeHeight`, `imageOrientation: 'flipY'`, `resizeQuality: 'pixelated'`.
- `canvas.addFont(bytes)`: the families of a font file, kept for the scripts. `canvas.fontFamilies(font)`. `canvas.setFontFace(name, families, shown)`.
- `canvas.release(kind, slot)`.

## Components (palettes and prompts)

`getComponents()` (`src/dialog.js`) gives `{ name, …definition, value }`, without functions, colors as `#rrggbb`. Types: `number` (`min`, `max` or `range`, `fractionDigits`, `steppers`, `increment`, `units`: point, pica, inch, millimeter, centimeter, percent, degree), `slider`/`range`, `boolean`/`checkbox`, `list` (`options`), `color`, `string` (`multiline`, `rows`), `button`, `text`, `ruler`, `group` (`content`, components laid out as a `direction` of `'column'`, the default, or `'row'`; with a `title`, a section the user can fold, `collapsed`), `canvas` (`height`; what its `onDraw({ context, size, pixelRatio })` draws, again when its `revision` changes, which `draw()` does; the pointer in it goes to its `onPointer({ type, point, modifiers, count })`, `type` one of `'down'`, `'drag'`, `'up'`, `'move'`), and in a palette's menu `menu-entry` and `menu-separator`. All take `label`, `visible`, `enabled`, `fullSize`, `toolTip`, `width`, `length`, and those with values `mixed`: the values it stands for differ, which the app shows as "—" until the user sets one, which clears it. A field the user is typing in keeps what they typed until they leave it or press Return, whatever the script sets meanwhile.

## What the bundle gives the app

- `takePalettes(scope)`: the palettes of the script in `scope` new or changed since the last call, `{ id, title, components }`. `hasPalettes(scope)`, which keeps a script running. `handlePaletteEvent(scope, id, 'change' | 'collapse' | 'click' | 'close', name, value)`, `'collapse'` with whether the user folded the group, `'resize'` with a canvas component's `{ width, height, pixelRatio }` once laid out, and `'pointer'` with `{ type: 'down' | 'move' | 'up', x, y, modifiers: { shift, control, alt, meta }, count }` in it. The app shows a fold and a value the user set, which clears `mixed`, without their being reported back. `takeCanvas(scope, id, name)`: what a canvas component draws at its last size, as `drawOverlay()` gives it, taken after each resize and when its `revision` changes.
- `dispatchKey(type, init)`, `hasKeyListeners()`.
- `getSelection(project)`: the selected items' keys and the selected segments of their paths, as JSON `{ keys, segments }`, where `segments` holds `[key, [[subpath, index], …]]` pairs; a compound path's own paths are its subpaths, in order.
- `getPaths(scope, json)`: the paths in `json`, a JSON list of Paper.js items, also those in compound paths and groups, without adding them to a project: as JSON `[closed, [x, y, inX, inY, outX, outY, …]]` pairs, each segment's point and handles, absolute, in the items' coordinates.
- `setScript(scope, file, directory, preferences)`: the `script` of the script in `scope`: `file` and `directory` as `LocalFile`s, and `preferences` from their JSON (Paper.js's, so Colors and Points come back). `getPreferences(scope)`: their JSON, which the app keeps once a unit of work is done, when it changed.
- `keepsRunning(scope)`: whether the script in `scope` has work left of its own: a tool, `onFrame` or `onResize`, palettes, timers, or a run that still awaits. `stopScript(scope)`: stops it (see Running).
- `formatError(error)`: an error's text with the scripts' stack frames, as the console writes it, for errors the app reports itself.
- `setLocation(href)`, `setupWorker(name, isShared)` (gives what receives messages or connected ports), `makePort(number)`, `getBytes(blob)`, `getGeometryValues(object)`, `notifyRejections`.
- `watchEffects(Effect)`, `hasEffects()`, `applyEffect(scope, type, parameters, art, key)` (VectorCraft).
- `setupDocuments(paper)`: `Project.open(file, { activate })`, `Project.create(size, { activate })`, `Project.exportFormats`, and each project's `file`, `name`, `modified`, `save(file)`, `export(file, { format })`, `show()` and `close({ discard })`, through `documents.*`.
- `setupArtboards(paper)`: each project's `artboards`, `activeArtboard` and `addArtboard({ bounds, name })`, and the artboards' `index`, `name`, `bounds`, `locked` and `remove()`, through `artboards.*`.
- `setupSwatches(paper)`: each project's `swatches` and `addSwatch(definition, { group, global, spot })`, and the swatch and pattern definitions' `group` and `remove()`, through `swatches.*`.

## Clone

Structured serialization, which messages and `structuredClone()` use: primitives; objects and arrays deeply (own enumerable properties), shared and cyclic ones kept; `Date`, `RegExp`, `Map`, `Set`, `ArrayBuffer`, typed arrays, `DataView`, the `Error` classes, boxed primitives, `Blob`, `ImageData` and the geometry classes as themselves. Functions, symbols and other objects throw a `DataCloneError`. `structuredClone(value, { transfer })` copies and detaches the buffers it transfers.

## Running

- Each script runs in a scope of its own, where the bundle keeps what the script has of its own: `script`, its exported handlers, `Palette` and its palettes, its timers (`setTimeout`, `setInterval`, `requestAnimationFrame`, which run in the scope) and what it imports. An app may give each script a realm of its own, or run several scopes in one realm, as on the web, where `project` and `view` are the realm's, so its scripts share them. On a shared view, each script has a global `onFrame` and `onResize` of its own, but `view.onFrame` holds one handler, the last one set. Scripts that run side by side add theirs with `view.on('frame', …)`, and take them off with `view.off()` in `onStop`, as stopping a script doesn't. What a script opens through the realm, requests, sockets, event sources, channels, ports, locks, workers, key listeners, effects and `localStorage`, is the realm's.
- An app with a realm per script calls `scope.install(globalThis)` once it has made the scope, as the Rust runtime does, so that the script's `project` and `view` follow the active project. Without it, they stay those the script started with. With several scopes in a realm, they'd be those of the scope installed last, for all scripts.
- Running a script doesn't stop the others. Running a script that is already running stops it first, so there is at most one run of each script file.
- A script keeps running while it has work of its own, a tool, `onFrame`, timers, palettes or a run that still awaits (`keepsRunning(scope)`), or the realm has effects (`hasEffects()`), draw handlers in the script's project, key listeners (`hasKeyListeners()`), or open requests, sockets, event sources, channels, started ports, waiting locks or workers. Once none is left, the app ends it with `stopScript(scope)`. In a realm with several scripts, only what `keepsRunning(scope)` covers is the script's own.
- The app shows which scripts are running and lets the user stop each one; Stop Running Scripts stops all of them. Scripts the user marked Run at Startup run once the app has launched.
- `stopScript(scope)` stops a script: its `onStop` runs, then its tools, palettes, timers, `onFrame` and `onResize` go, and its handlers and modules are forgotten, so running it again starts it anew. The app closes what it shows of the script's palettes and removes its tool buttons, so the toolbar shows only running scripts' tools. Illustrator can't remove tool buttons while it runs: a stopped script's stays there until Illustrator restarts, with its name and icon, and picking it runs the script again. An app with a realm per script then drops the realm, which ends the rest.
- Each unit of work is one step to undo, except that a drag is one step: a tool's from the button going down to going up, and the changes the app sends while the user drags a palette's value (a slider, a number's scrubber) up to its release. A tool's step is named after the tool, a palette's after the titled group the component is in, or else the palette's title, as a component's label alone ("W") says little.
- At the end of each unit of work, the app calls `project.emitChange()` on the projects the work changed or the app wrote into, which tells their `change` handlers whether the selection or the content changed. The handlers' own changes are told at the end of the next unit.
- The app shows the cursor the active tool asks for, `tool.cursor`, read after each unit of work, and its own for none or a name it doesn't know. The names are CSS's where it has them, `default`, `pointer`, `crosshair`, `move`, `copy`, `text`, `grab`, `grabbing`, `zoom-in`, `zoom-out`, `not-allowed` and `n-resize` to `nw-resize` in 8 directions, and `pen`, `pen-add`, `pen-remove`, `pen-close`, `pen-continue`, `direct-select`, `rotate` and `eyedropper`.
- `script.preferences` is kept after each unit of work, when it changed.
- A script that works for longer than 5 seconds is asked about: Wait asks again later, Stop ends it. An app that can't interrupt a script, such as one running scripts in a web page, says so.

## Modules

- `import` resolves its specifier against the URL of the importing code, the script's for its own imports, and reads the module with `readModule(url)`; an `http:` or `https:` one shows in the console.
- A `.pjs` module is PaperScript, with operator overloading, any other plain JavaScript, unless the import says which with `with { type: 'paperscript' }` or `with { type: 'javascript' }`.
- The modules that code imports statically run before it, one after the other, as ES modules do; dynamic `import()` loads them as it's called. Each module runs once per script, per kind, in the script's scope; a cycle throws, and one that failed runs again the next time it's imported.
