import { inject } from './define.js'

// Scriptographer 2.9's shape constructors, `new Path.Circle(center, radius)`,
// as the factories of Paper.js that replaced them, with the number of arguments
// each factory takes. 2.9's forms with numbers in place of points, sizes or
// rectangles, or with more arguments, throw, as does its spiral:
const shapes = [
  ['Line', 'line', 2],
  ['Rectangle', 'rectangle', 2],
  ['RoundRectangle', 'rectangle', 2],
  ['Oval', 'ellipse', 1],
  ['Circle', 'circle', 2],
  ['Arc', 'arc', 3],
  ['RegularPolygon', 'regularPolygon', 3],
  ['Star', 'star', 4],
  ['Spiral', null, 0]
]

export function setupShapes(Path) {
  for (const [name, factory, count] of shapes) {
    inject(Path, {
      // A function, so that scripts can call it with `new` too:
      [name]: function (...args) {
        if (factory && typeof args[0] !== 'number' && args.length <= count) {
          return Path[factory](...args)
        } else {
          throw new TypeError(
            factory
              ? `Unsupported arguments for Path.${name}(): pass them as Path.${
                  factory
                }() takes them.`
              : `Unsupported shape: Path.${name}(), which Paper.js has none of.`
          )
        }
      }
    })
  }
}
