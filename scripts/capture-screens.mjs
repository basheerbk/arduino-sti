// Captures course screenshots from the running simulator (npm run dev) at 1920×1080.
// Uses the installed Edge (or Chrome) in headless mode over the DevTools protocol — no extra packages.
//
//   node scripts/capture-screens.mjs            all shots
//   node scripts/capture-screens.mjs c01 parts  only shots whose file name starts with these (or groups)
//
// Output: simulator-screens/<group>/<file>.png
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'simulator-screens');
const APP = process.env.APP_URL ?? 'http://localhost:5173/';
const PORT = 9333;
const W = 1920;
const H = 1080;
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/** wiring / running / code shots for a course circuit from scripts/course/. */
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

class Page {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(fn, ...args) {
    const expression = typeof fn === 'string' ? fn : `(${fn})(...${JSON.stringify(args)})`;
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async waitFor(expr, ms = 10000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval(`!!(${expr})`)) return;
      await sleep(50);
    }
    const where = await this.eval('location.href + " (" + document.readyState + ")"').catch((e) => e.message);
    throw new Error(`timed out waiting for: ${expr} — page is at ${where}`);
  }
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
  /** Builds a course circuit in the page (scripts/course/module1.js). */
  async circuit(key) {
    return this.eval(async (key) => {
      const { CIRCUITS } = await import('/scripts/course/module1.js');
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

async function launch() {
  const exe = BROWSERS.find((b) => existsSync(b));
  if (!exe) throw new Error('Edge or Chrome not found');
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); throw new Error(`port ${PORT} is already in use (a browser left over from an earlier run?)`); } catch (e) { if (e.message.startsWith('port')) throw e; }
  const profile = mkdtempSync(join(tmpdir(), 'uno-capture-'));
  const proc = spawn(exe, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    `--window-size=${W},${H}`, '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(100);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const page = new Page(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const close = async () => {
    // Killing the launcher process can leave Edge running on Windows, so ask the browser to quit.
    try {
      const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      const bws = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((r, j) => { bws.onopen = r; bws.onerror = j; });
      bws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
      await sleep(800);
    } catch {}
    ws.close();
    proc.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  };
  return { page, close };
}

// ---------------------------------------------------------------- main

const filters = process.argv.slice(2);
const todo = SHOTS.filter((s) => !filters.length || filters.some((f) => s.file.startsWith(f) || s.group === f));
const { page, close } = await launch();
const results = [];
try {
  // Start clean: no saved project, no welcome screen.
  await page.send('Page.navigate', { url: APP });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(APP)}) && document.readyState === 'complete'`);
  await page.eval(() => { localStorage.clear(); localStorage.setItem('uno-sim-welcome-v1', '1'); });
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
