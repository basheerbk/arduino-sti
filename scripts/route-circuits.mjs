// Works out the wire paths of the circuits in more-lessons.js and writes src/course/routes.js.
// Run with the dev server on (npm run dev):
//   node scripts/route-circuits.mjs          all circuits
//   node scripts/route-circuits.mjs c21      one circuit
import { writeFileSync } from 'node:fs';
import { launch, APP, sleep } from './lib/browser.mjs';
import { ROUTES } from '../src/course/routes.js';
import { MORE } from '../src/course/more-lessons.js';

const wanted = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(MORE);
const out = process.argv.length > 2 ? { ...ROUTES } : {};
const { page, close } = await launch({ width: 1600, height: 1000 });
try {
  await page.goto(APP + '?routes');
  await page.waitFor('window.sim');
  await sleep(500);
  for (const id of wanted) {
    if (!MORE[id].blocks.length) continue;
    const r = await page.eval(async (id) => {
      const { buildCircuit } = await import('/src/course/more-circuits.js');
      const { route } = await import('/scripts/lib/router.js');
      const { breadboardHole } = await import('/src/parts/custom.js');
      const c = buildCircuit(id, {});
      await sim.loadProject(c);
      await new Promise((r) => setTimeout(r, 400));
      const part = (id) => c.parts.find((p) => p.id === id);
      const el = (id) => sim.editor.elements.get(id);
      const pin = ({ part: pid, pin: name }) => {
        const p = part(pid), o = p.type === 'breadboard' ? breadboardHole(name) : el(pid).pinInfo.find((x) => x.name === name);
        return { x: p.x + o.x, y: p.y + o.y };
      };
      const boxes = c.parts.map((p) => ({ type: p.type, x: p.x, y: p.y, w: el(p.id).offsetWidth, h: el(p.id).offsetHeight }));
      const wires = c.wires.map((w) => ({ id: w.id, a: pin(w.from), b: pin(w.to) }));
      const bb = part('bb');
      const holes = bb ? el('bb').pinInfo.map((h) => ({ x: bb.x + h.x, y: bb.y + h.y })) : [];
      return route(wires, boxes, wires.flatMap((w) => [w.a, w.b]), holes, { tries: 120 });
    }, id);
    out[id] = r.routes;
    console.log(id, 'cost', r.cost);
  }
} finally {
  await close();
}
const body = Object.entries(out).map(([id, wires]) => `  ${id}: {\n${Object.entries(wires).map(([w, pts]) => `    '${w}': ${JSON.stringify(pts)},`).join('\n')}\n  },`).join('\n');
writeFileSync(new URL('../src/course/routes.js', import.meta.url), `// Made by scripts/route-circuits.mjs: the bend points of each wire, by circuit and wire name.\nexport const ROUTES = {\n${body}\n};\n`);
