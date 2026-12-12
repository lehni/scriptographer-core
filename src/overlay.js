import { canvasSurface } from './canvas.js'

// The overlay the app shows over the document, of what the items' `onDraw`
// and `onDrawSelection` handlers draw: `project.draw()` into a canvas of the
// view's size in device pixels, as a browser's view draws, with `matrix` from
// the document to the view.

let overlay = null

// The pixels the handlers drew, as `getPixels()` gives them; null when nothing
// in the project draws.
export function drawOverlay(project, matrix, width, height, pixelRatio) {
  if (project.hasDrawHandlers()) {
    overlay = drawScaled(overlay, width, height, pixelRatio, context =>
      project.draw(context, matrix, pixelRatio)
    )
    return getPixels(overlay)
  } else {
    overlay = null
    return null
  }
}

// Draws with `draw(context)` in points into `canvas`, cleared, or into a new
// one when it isn't `width` × `height` points in device pixels. Returns the
// canvas drawn into.
export function drawScaled(canvas, width, height, pixelRatio, draw) {
  const pixelWidth = Math.round(width * pixelRatio)
  const pixelHeight = Math.round(height * pixelRatio)
  if (canvas?.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas = new OffscreenCanvas(pixelWidth, pixelHeight)
  }
  const context = canvas.getContext('2d')
  context.save()
  try {
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, pixelWidth, pixelHeight)
    context.scale(pixelRatio, pixelRatio)
    draw(context)
  } finally {
    context.restore()
  }
  return canvas
}

// The pixels of `canvas` as the app takes them: the slot of the canvas, or
// `ImageData` in a browser's realm, whose canvases have no slots.
export function getPixels(canvas) {
  return (
    canvasSurface(canvas) ??
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  )
}
