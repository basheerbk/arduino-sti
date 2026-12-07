// Captures course screenshots from the running simulator (npm run dev) at 1920×1080.
// Uses the installed Edge (or Chrome) in headless mode over the DevTools protocol — no extra packages.
//
//   node scripts/capture-screens.mjs            all shots
//   node scripts/capture-screens.mjs c01 parts  only shots whose file name starts with these (or groups)
//
// Output: simulator-screens/<group>/<file>.png
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, BrowserPage, launch, sleep } from './lib/browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'simulator-screens');
const W = 1920;
const H = 1080;

// ---------------------------------------------------------------- sketches

const EMPTY = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;

/** Lines of [code, comment] with the comments lined up in one column. */
const aligned = (rows) => {
  const w = Math.max(...rows.filter((r) => r[1]).map((r) => r[0].length)) + 2;
  return rows.map(([c, cm]) => (cm ? `${c.padEnd(w)}// ${cm}` : c)).join('\n');
};

const blink = (ms) => `// Blink: turns the built-in LED on and off, over and over.

${aligned([
  ['void setup() {'],
  ['  pinMode(LED_BUILTIN, OUTPUT);', 'pin 13 is an output'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  digitalWrite(LED_BUILTIN, HIGH);', 'LED on'],
  [`  delay(${ms});`, 'wait'],
  ['  digitalWrite(LED_BUILTIN, LOW);', 'LED off'],
  [`  delay(${ms});`, 'wait'],
  ['}'],
])}
`;

const unoOnly = (code, name) => ({
  name,
  code,
  parts: [{ id: 'uno', type: 'uno', x: 300, y: 300, rot: 0, props: {} }],
  wires: [],
});

// ---------------------------------------------------------------- shots

// LED brightness is averaged over each frame, so a frame where an LED switched part-way through
// shows it half lit. A shot waits for a frame where the LEDs that should be on are steadily on
// (red reaches 1, green and yellow about 0.75 through 220 Ω) and every other LED is fully off.
const lit = (id) => `sim.editor.elements.get('${id}').brightness > 0.6`;
const dark = (id) => `sim.editor.elements.get('${id}').brightness === 0`;

/** The buzzer's music note loops every 1.5 s and is fully visible from 10 % to 75 % of it: wait for the middle. */
const noteShowing = (p, id) =>
  p.waitFor(`(() => { const a = sim.editor.elements.get('${id}').shadowRoot.getAnimations()[0]; const t = a && a.currentTime % 1500; return t > 400 && t < 900; })()`);

/** wiring / running / code shots for a course circuit from src/course/. */
const course = (cls, slug, running, { codeFont = 19 } = {}) => {
  const shot = (kind, run) => ({ file: `${cls}-${slug}-${kind}`, group: cls, run });
  return [
    shot('wiring', async (p) => {
      await p.load(await p.circuit(cls), { side: 640 });
      await p.fit(0.9);
    }),
    shot('running', async (p) => {
      const c = await p.circuit(cls);
      await p.load(c, { side: 640 });
      await p.fit(0.9);
      await p.eval(() => sim.start());
      await p.waitFor('sim.engine && sim.engine.running');
      await running(p, c.ids);
    }),
    shot('code', async (p) => {
      await p.load(await p.circuit(cls), { side: 1000, big: codeFont, noSerial: true });
      await p.fit(0.88);
    }),
  ];
};
// Each shot: { file, group, run: async (page) => clip|undefined }

const PARTS = [
  ['uno', 'uno'],
  ['breadboard', 'breadboard'],
  ['led', 'led'],
  ['resistor', 'resistor'],
  ['button', 'buttonModule'],
  ['buzzer', 'buzzer'],
  ['potentiometer', 'pot'],
  ['ldr', 'ldr'],
  ['sound-sensor', 'sound'],
  ['lcd-i2c', 'lcd'],
  ['dht11', 'dht11'],
  ['ir-sensor', 'irSensor'],
  ['ultrasonic', 'ultrasonic'],
  ['servo', 'servo'],
  ['stepper', 'stepper'],
  ['soil-moisture', 'soil'],
  ['water-level', 'water'],
];

const SHOTS = [
  {
    file: 'c01-getting-started-empty',
    group: 'c01',
    async run(p) {
      await p.load(unoOnly(EMPTY, 'My first project'), { side: 620 });
      await p.fit(0.62);
    },
  },
  {
    file: 'c01-getting-started-code',
    group: 'c01',
    async run(p) {
      await p.load(unoOnly(blink(1000), 'Blink'), { side: 900, big: true });
      await p.fit(0.7);
    },
  },
  {
    file: 'c01-getting-started-running',
    group: 'c01',
    async run(p) {
      await p.load(unoOnly(blink(1000), 'Blink'), { side: 900, big: true });
      await p.fit(0.7);
      await p.startAndWait("sim.editor.elements.get('uno').led13 === true");
    },
  },
  {
    file: 'c01-getting-started-edit',
    group: 'c01',
    async run(p) {
      await p.load(unoOnly(blink(200), 'Blink'), { side: 900, big: true });
      await p.fit(0.7);
      const n = await p.eval(() => {
        const doc = sim.code.value;
        const ranges = [];
        for (let i = doc.indexOf('delay(200)'); i >= 0; i = doc.indexOf('delay(200)', i + 1)) ranges.push([i + 6, i + 9]);
        return sim.code.highlight(ranges);
      });
      if (n !== 2) throw new Error(`expected 2 highlights, got ${n}`);
    },
  },
  {
    file: 'c01-getting-started-run-button',
    group: 'c01',
    async run(p) {
      await p.load(unoOnly(blink(1000), 'Blink'), { side: 620 });
      await p.fit(0.62);
      // A 16:9 close-up of the top bar, centred on the Start button, scaled up to 1920×1080.
      const r = await p.eval(() => {
        const b = document.getElementById('run').getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      });
      const cw = 960;
      const ch = 540;
      const x = Math.max(0, Math.min(W - cw, r.x - cw / 2));
      return { x, y: 0, width: cw, height: ch, scale: W / cw };
    },
  },
  ...PARTS.map(([slug, type]) => ({
    file: `part-${slug}`,
    group: 'parts',
    async run(p) {
      await p.load(
        { name: slug, code: EMPTY, parts: [{ id: type === 'uno' ? 'uno' : 'p1', type, x: 300, y: 300, rot: 0, props: {} }], wires: [] },
        { codeHidden: true, paletteHidden: true },
      );
      await p.fit(type === 'breadboard' || type === 'uno' ? 0.72 : 0.5);
    },
  })),
  // Module 1: each class gets wiring (not running), running (output on) and code shots.
  ...course('c02', 'led-breadboard', (p, ids) => p.freezeWhen(lit(ids.led))),
  ...course('c03', 'traffic-light', (p, ids) => p.freezeWhen(`${lit(ids.green)} && ${dark(ids.yellow)} && ${dark(ids.red)}`)),
  ...course('c04', 'led-chaser', (p, ids) => {
    const others = Object.values(ids.leds).filter((id) => id !== ids.middle);
    return p.freezeWhen([lit(ids.middle), ...others.map(dark)].join(' && '));
  }),
  ...course('c05', 'push-button', async (p, ids) => {
    await p.press(ids.button);
    await p.freezeWhen(lit(ids.led));
  }),
  ...course('c06', 'passive-buzzer', async (p, ids) => {
    await p.freezeWhen(`sim.editor.elements.get('${ids.buzzer}').hasSignal === true`);
    await noteShowing(p, ids.buzzer);
  }),
  ...course('c07', 'pedestrian-crossing', async (p, ids) => {
    await p.press(ids.button);
    await p.freezeWhen(`${lit(ids.red)} && ${dark(ids.yellow)} && ${dark(ids.green)} && sim.editor.elements.get('${ids.buzzer}').hasSignal === true`, 12000);
    await noteShowing(p, ids.buzzer);
  }, { codeFont: 18 }), // 18 px so all 32 lines fit
];

// ---------------------------------------------------------------- DevTools protocol

class Page extends BrowserPage {
  async open() {
    await this.send('Page.navigate', { url: APP });
    await this.waitFor("window.sim && document.readyState === 'complete'");
    await this.eval(() => {
      const css = document.createElement('style');
      css.id = 'capture-css';
      css.textContent = `
        #hint, .pin-tip, .toasts, .cm-cursor, .cm-tooltip { display: none !important; }
        body.cap-big .cm-editor { font-size: var(--cap-font, 19px) !important; }
        body.cap-big .cm-gutters { font-size: calc(var(--cap-font, 19px) - 2px) !important; }
        body.cap-nopal .palette { visibility: hidden !important; overflow: hidden !important; border: 0 !important; }
        body.cap-nopal .layout { --pal-w: 0px !important; }
      `;
      document.head.append(css);
    });
  }
  /** Loads a project and sets up the panels. */
  async load(project, { side = 520, big = false, codeHidden = false, paletteHidden = false, noSerial = false } = {}) {
    await this.eval(
      async (project, side, big, codeHidden, paletteHidden, noSerial) => {
        sim.stop();
        document.querySelector('.modal-close')?.click();
        await sim.loadProject(project);
        const layout = document.getElementById('layout');
        layout.style.setProperty('--side-w', `${side}px`);
        layout.classList.toggle('code-hidden', codeHidden);
        document.body.classList.toggle('cap-big', !!big);
        document.body.style.setProperty('--cap-font', `${typeof big === 'number' ? big : 19}px`);
        document.body.classList.toggle('cap-nopal', paletteHidden);
        const serial = document.getElementById('serialPanel');
        serial.style.flexBasis = '170px';
        serial.style.display = noSerial ? 'none' : '';
        document.getElementById('hsplit').style.display = noSerial ? 'none' : '';
        sim.editor.select(null);
        sim.code.highlight();
        sim.code.view.contentDOM.blur();
        document.activeElement?.blur?.();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      },
      project, side, big, codeHidden, paletteHidden, noSerial,
    );
    await sleep(400);
  }
  /** Zooms so the circuit fills `frac` of the canvas, centred. */
  async fit(frac) {
    await this.eval((frac) => {
      const ed = sim.editor;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of ed.project.parts) {
        const w = ed.wrappers.get(p.id);
        const rot = (p.rot ?? 0) % 180 !== 0;
        const pw = rot ? w.offsetHeight : w.offsetWidth;
        const ph = rot ? w.offsetWidth : w.offsetHeight;
        const cx = p.x + w.offsetWidth / 2;
        const cy = p.y + w.offsetHeight / 2;
        minX = Math.min(minX, cx - pw / 2); maxX = Math.max(maxX, cx + pw / 2);
        minY = Math.min(minY, cy - ph / 2); maxY = Math.max(maxY, cy + ph / 2);
      }
      for (const w of ed.project.wires) for (const [x, y] of ed.wirePoints(w) ?? []) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      const r = ed.canvas.getBoundingClientRect();
      const zoom = Math.min((r.width * frac) / (maxX - minX), (r.height * frac) / (maxY - minY), 12);
      ed.view = { zoom, x: (r.width - (maxX - minX) * zoom) / 2 - minX * zoom, y: (r.height - (maxY - minY) * zoom) / 2 - minY * zoom };
      ed.applyView();
    }, frac);
    await sleep(250);
  }
  /** Builds a course circuit in the page (src/course/circuits.js). */
  async circuit(key) {
    return this.eval(async (key) => {
      const { CIRCUITS } = await import('/src/course/circuits.js');
      return CIRCUITS[key]();
    }, key);
  }
  /** Presses and holds a push button or button module. */
  async press(id) {
    await this.eval((id) => {
      const el = sim.editor.elements.get(id);
      el.setState({ pressed: true });
      el.dispatchEvent(new Event('button-press'));
    }, id);
  }
  /** Lets the running simulation go on until `expr` holds, then freezes it on that frame. */
  async freezeWhen(expr, ms = 8000, minSeconds = 0.5) {
    await this.eval(async (expr, ms, minSeconds) => {
      const test = new Function(`return (${expr});`);
      const cond = () => sim.engine.seconds >= minSeconds && test(); // so the timer doesn't read 0.0 s
      const e = sim.engine;
      await new Promise((resolve, reject) => {
        const prev = e.onFrame;
        const timer = setTimeout(() => { e.onFrame = prev; reject(new Error(`timed out waiting for: ${expr}`)); }, ms);
        e.onFrame = (...a) => {
          prev?.(...a);
          if (!cond()) return;
          clearTimeout(timer);
          e.stop(); // halts the clock; the parts keep showing this frame
          e.onFrame = prev;
          resolve();
        };
      });
    }, expr, ms, minSeconds);
    await sleep(300);
  }
  async startAndWait(expr) {
    await this.eval(() => sim.start());
    await this.waitFor(`sim.engine && (${expr})`);
  }
  async capture(path, clip) {
    const params = { format: 'png', captureBeyondViewport: false };
    if (clip) params.clip = clip;
    const { data } = await this.send('Page.captureScreenshot', params);
    writeFileSync(path, Buffer.from(data, 'base64'));
  }
}

// ---------------------------------------------------------------- main

const filters = process.argv.slice(2);
const todo = SHOTS.filter((s) => !filters.length || filters.some((f) => s.file.startsWith(f) || s.group === f));
const { page, close } = await launch({ width: W, height: H, PageClass: Page });
const results = [];
try {
  // Start clean: no saved project, no welcome screen.
  await page.goto();
  await page.eval(() => { localStorage.clear(); localStorage.setItem('uno-sim-welcome-v1', '1'); localStorage.setItem('uno-sim-skip-start', '1'); });
  await page.open();
  for (const shot of todo) {
    const dir = join(OUT, shot.group);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${shot.file}.png`);
    try {
      const clip = await shot.run(page);
      await page.eval(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
      await page.capture(path, clip);
      results.push({ file: shot.file, ok: true });
      console.log(`saved   ${shot.group}/${shot.file}.png`);
    } catch (err) {
      results.push({ file: shot.file, ok: false, error: err.message });
      console.log(`FAILED  ${shot.file}: ${err.message}`);
    }
  }
} finally {
  await page.eval(() => sim.stop()).catch(() => {});
  await close();
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
