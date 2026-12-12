// Pictures for the slides (src/course/decks.js): each class's finished circuit, running, on a
// clear background. Run with the dev server on (npm run dev), then:
//   node scripts/make-slide-pictures.mjs          every class
//   node scripts/make-slide-pictures.mjs c08      some classes
// Output: public/course/<class>/circuit.png, and src/course/circuit-spots.js: where each part
// and wire is in its picture, for the numbers on the building slides. Part pictures in
// public/course/parts come from scripts/export-part-svgs.mjs; the resistors are written here,
// with their own colour bands.
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { launch, APP, sleep } from './lib/browser.mjs';

const SPOTS = 'src/course/circuit-spots.js';
const spots = existsSync(SPOTS) ? JSON.parse(readFileSync(SPOTS, 'utf8').replace(/^[^{]*/, '').replace(/;\s*$/, '')) : {};

const { page, close } = await launch({ width: 1600, height: 1400 });
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('uno-sim-welcome-v1','1'); localStorage.setItem('uno-sim-skip-start','1');` });
  await page.goto(APP + '?practice');
  await page.waitFor('window.sim');
  mkdirSync('public/course/parts', { recursive: true });
  for (const ohms of ['220', '330']) {
    writeFileSync(`public/course/parts/resistor-${ohms}.svg`, await page.eval(async (ohms) => {
      const el = document.createElement('wokwi-resistor');
      el.value = ohms;
      document.body.append(el);
      await el.updateComplete;
      const svg = el.shadowRoot.querySelector('svg');
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
      const text = new XMLSerializer().serializeToString(svg);
      el.remove();
      return text;
    }, ohms));
  }
  const ids = process.argv.length > 2 ? process.argv.slice(2) : await page.eval(async () => Object.keys((await import('/src/course/lessons.js')).LESSONS));
  for (const id of ids) {
    const { clip, at } = await page.eval(async (id) => {
      const { LESSONS } = await import('/src/course/lessons.js');
      const project = LESSONS[id].circuit();
      await sim.loadProject(project);
      await new Promise((r) => setTimeout(r, 700));
      sim.start();
      await new Promise((r) => setTimeout(r, project.parts.some((p) => p.type === 'lcd') ? 2200 : 350));
      const canvas = document.querySelector('.canvas');
      // Only the circuit: no toolbar, hints or dotted background.
      const css = document.createElement('style');
      css.textContent = 'html, body, body *:has(.canvas), .canvas { background: transparent !important; } body *:not(:has(.canvas)):not(.canvas):not(.canvas *) { visibility: hidden !important; } .canvas > :not(.world) { visibility: hidden !important; } .stage::after { display: none !important; }';
      document.head.append(css);
      const boxes = [...canvas.querySelectorAll('.parts-layer > *, .wire-layer .wires > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
      const x = Math.min(...boxes.map((r) => r.left)) - 6, y = Math.min(...boxes.map((r) => r.top)) - 6;
      const clip = { x, y, width: Math.max(...boxes.map((r) => r.right)) + 6 - x, height: Math.max(...boxes.map((r) => r.bottom)) + 6 - y, scale: 1.5 };
      const round = (v) => Math.round(v * 1000) / 1000;
      const at = {};
      for (const p of project.parts) {
        const r = canvas.querySelector(`.parts-layer [data-id="${p.id}"]`)?.getBoundingClientRect();
        if (r) at[p.id] = [(r.left - x) / clip.width, (r.top - y) / clip.height, r.width / clip.width, r.height / clip.height].map(round);
      }
      for (const w of project.wires) {
        const path = canvas.querySelector(`.wire-layer [data-wire="${w.id}"] .wire-line`);
        if (!path) continue;
        const m = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
        at[w.id] = [(m.x - x) / clip.width, (m.y - y) / clip.height].map(round);
      }
      return { clip, at };
    }, id);
    await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await sleep(150);
    mkdirSync(`public/course/${id}`, { recursive: true });
    const shot = await page.send('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(`public/course/${id}/circuit.png`, Buffer.from(shot.data, 'base64'));
    spots[id] = { size: [Math.round(clip.width * 1.5), Math.round(clip.height * 1.5)], at };
    console.log(id, ...spots[id].size, Object.keys(at).length, 'spots');
    await page.goto(APP + '?practice&next');
    await page.waitFor('window.sim');
  }
  const rows = Object.keys(spots).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(spots[id])}`);
  writeFileSync(SPOTS, `// Made by scripts/make-slide-pictures.mjs: the size of each class's circuit picture, and where its\n// parts [x, y, width, height] and wires [x, y] are, as fractions of the picture.\nexport const SPOTS = {\n${rows.join(',\n')}\n};\n`);
} finally {
  await close();
}
