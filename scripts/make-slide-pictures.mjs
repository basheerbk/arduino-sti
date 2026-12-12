// Pictures for the slides in src/course/decks.js: each class's finished circuit, running, on a
// clear background. Run with the dev server on (npm run dev), then:
//   node scripts/make-slide-pictures.mjs c02
// Output: public/course/<class>/circuit.png. Part pictures in public/course/parts come from
// scripts/export-part-svgs.mjs; the 330 Ω resistor is written here, with its own colour bands.
import { writeFileSync, mkdirSync } from 'node:fs';
import { launch, APP, sleep } from './lib/browser.mjs';

const { page, close } = await launch({ width: 1600, height: 1400 });
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('uno-sim-welcome-v1','1'); localStorage.setItem('uno-sim-skip-start','1');` });
  await page.goto(APP + '?practice');
  await page.waitFor('window.sim');
  mkdirSync('public/course/parts', { recursive: true });
  writeFileSync('public/course/parts/resistor-330.svg', await page.eval(async () => {
    const el = document.createElement('wokwi-resistor');
    el.value = '330';
    document.body.append(el);
    await el.updateComplete;
    const svg = el.shadowRoot.querySelector('svg');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    const text = new XMLSerializer().serializeToString(svg);
    el.remove();
    return text;
  }));
  for (const id of process.argv.slice(2)) {
    const clip = await page.eval(async (id) => {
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
      return { x, y, width: Math.max(...boxes.map((r) => r.right)) + 6 - x, height: Math.max(...boxes.map((r) => r.bottom)) + 6 - y, scale: 1.5 };
    }, id);
    await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await sleep(150);
    mkdirSync(`public/course/${id}`, { recursive: true });
    const shot = await page.send('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(`public/course/${id}/circuit.png`, Buffer.from(shot.data, 'base64'));
    console.log(id, Math.round(clip.width), '×', Math.round(clip.height));
    await page.goto(APP + '?practice&next');
    await page.waitFor('window.sim');
  }
} finally {
  await close();
}
