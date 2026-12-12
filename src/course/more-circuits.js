// Circuits for class 1 and classes 8 to 31, built from the parts listed in more-lessons.js.
// The bends of the wires come from routes.js, which scripts/route-circuits.mjs works out.
// After changing a part or a pin, run that script again (npm run dev must be running).
import { Builder, P } from '../projects.js';
import { MORE } from './more-lessons.js';
import { buildAll, tidy, usesBoard } from './blocks.js';
import { ROUTES } from './routes.js';

class LessonBuilder extends Builder {
  constructor(routes) {
    super();
    this.routes = routes;
  }
  named(id) {
    this.parts.at(-1).id = id;
    return id;
  }
  place(id, type, x, y, props) {
    this.part(type, x * P, y * P, props);
    return this.named(id);
  }
  plug(id, type, pin, hole, props) {
    this.onBoard(type, pin, 'bb', hole, props);
    return this.named(id);
  }
  wire(id, a, b, color) {
    super.wire(a, b, color);
    Object.assign(this.wires.at(-1), { id, points: this.routes[id] ?? [] });
  }
}

export function buildCircuit(id, routes = ROUTES[id] ?? {}) {
  const spec = MORE[id];
  const b = new LessonBuilder(routes);
  // A little higher than in Module 1, which leaves room for more wires above the Uno.
  if (usesBoard(spec)) b.place('bb', 'breadboard', 29.5, 5);
  buildAll(b, spec);
  return { name: spec.project, ...b.done(tidy(spec.code)) };
}

export const MORE_CIRCUITS = Object.fromEntries(Object.keys(MORE).map((id) => [id, () => buildCircuit(id)]));
