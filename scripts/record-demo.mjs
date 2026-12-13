// Records the home page's simulator video: the pedestrian crossing being built, coded and run.
// The real simulator is filmed frame by frame on a clock this script controls, so the result is
// an even 30 frames a second however slow the computer is. npm run dev must be running.
//
//   node scripts/record-demo.mjs
//
// Output: public/brand/simulator.mp4 and its still picture, public/brand/simulator.jpg
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, launch, sleep } from './lib/browser.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'brand');
const SIZE = { width: 1280, height: 760 };
const SCALE = 1.5;
const FPS = 30;
const BITRATE = 900_000;

/** Runs in the page: prepares the stage and leaves `demo.tick()`, which moves everything on by one frame. */
async function stage(FPS) {
  const { CIRCUITS } = await import('/src/course/circuits.js');
  const { editor, code } = sim;
  const full = CIRCUITS.c07();
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // Frame the finished circuit first, so the view never jumps while it is being built.
  await sim.loadProject(full);
  await pause(600);
  const view = { ...editor.view };
  const BLANK = 'void setup() {\n}\n\nvoid loop() {\n}\n';
  const isBase = (p) => p.type === 'uno' || p.type === 'breadboard';
  await sim.loadProject({ ...full, code: BLANK, parts: full.parts.filter(isBase), wires: [] });
  await pause(600);
  editor.view = view;
  editor.applyView();

  const cursor = document.createElement('div');
  cursor.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;filter:drop-shadow(0 2px 3px #0008)';
  cursor.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.6 14.8 L11.6 21.5 L14.6 20.2 L11.7 13.7 L18 13.5 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  document.body.append(cursor);
  const at = { x: 700, y: 420 };
  const show = () => (cursor.style.transform = `translate(${at.x - 5}px, ${at.y - 2}px)`);
  show();

  // The clock: time only moves when tick() is called.
  let now = performance.now();
  let queue = new Map();
  let ids = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (queue.set(++ids, f), ids);
  window.cancelAnimationFrame = (id) => queue.delete(id);
  const held = new WeakSet();
  const animations = () => [...document.getAnimations(), ...[...editor.elements.values()].flatMap((el) => el.shadowRoot?.getAnimations() ?? [])];

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
  const frames = (s) => Math.max(1, Math.round(s * FPS));
  const centre = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const toScreen = ([x, y]) => {
    const r = editor.canvas.getBoundingClientRect();
    return { x: r.left + view.x + x * view.zoom, y: r.top + view.y + y * view.zoom };
  };
  let mouse = null; // a press or release for the script to send as a real mouse event
  let hovering = false; // whether the real mouse follows the drawn one
  const wait = function* (s) {
    for (let i = frames(s); i > 0; i--) yield;
  };
  const move = function* (to, s, during) {
    const from = { ...at };
    for (let i = 1, n = frames(s); i <= n; i++) {
      const t = ease(i / n);
      at.x = from.x + (to.x - from.x) * t;
      at.y = from.y + (to.y - from.y) * t;
      during?.();
      yield;
    }
  };
  const click = function* (hold) {
    mouse = 'mousePressed';
    yield* wait(hold);
    mouse = 'mouseReleased';
    yield;
  };
  const card = (type) => document.querySelector(`.pal-item[data-type="${type}"]`);
  const scroller = (() => {
    let el = card('led');
    while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    return el;
  })();
  const scrollTo = function* (top, s) {
    const from = scroller.scrollTop;
    for (let i = 1, n = frames(s); i <= n; i++) {
      scroller.scrollTop = from + (top - from) * ease(i / n);
      yield;
    }
  };

  /** Carries a part from its card in the parts list to its place. */
  const place = function* (part) {
    yield* move(centre(card(part.type)), 0.22);
    const copy = { ...part, props: { ...part.props } };
    const end = { x: part.x, y: part.y };
    copy.x = -9999;
    editor.mountPart(copy);
    const wrap = editor.wrappers.get(copy.id);
    yield;
    const half = [wrap.offsetWidth / 2, wrap.offsetHeight / 2];
    const follow = () => {
      const w = editor.toWorld(at.x, at.y);
      copy.x = w.x - half[0];
      copy.y = w.y - half[1];
      editor.placeWrapper(copy);
    };
    yield* move(toScreen([end.x + half[0], end.y + half[1]]), 0.36, follow);
    Object.assign(copy, end);
    editor.placeWrapper(copy);
    editor.commit();
  };

  /** Draws a wire along its route, at an even speed. */
  const connect = function* (wire) {
    const pts = editor.wirePoints(wire);
    yield* move(toScreen(pts[0]), 0.12);
    const lengths = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    editor.startWire(wire.from.part, wire.from.pin);
    editor.wireColor = wire.color;
    for (let i = 1, n = frames(Math.min(0.5, 0.12 + total / 1100)); i <= n; i++) {
      let left = (total * i) / n;
      let k = 0;
      while (k < lengths.length - 1 && left > lengths[k]) left -= lengths[k++];
      const t = lengths[k] ? Math.min(1, left / lengths[k]) : 1;
      const tip = [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t];
      editor.drawing.points = pts.slice(1, k + 1);
      editor.updateTempWire({ x: tip[0], y: tip[1] });
      Object.assign(at, toScreen(tip));
      yield;
    }
    editor.cancelWire();
    editor.project.wires.push(wire);
    editor.commit();
  };

  const film = (function* () {
    const parts = full.parts.filter((p) => !isBase(p));
    const inKit = parts.filter((p) => p.type !== 'resistor');
    yield* wait(0.4);
    for (const p of inKit) yield* place(p);
    const list = scroller.getBoundingClientRect();
    yield* scrollTo(scroller.scrollTop + centre(card('resistor')).y - (list.top + list.height / 2), 0.4);
    for (const p of parts) if (p.type === 'resistor') yield* place(p);
    for (const w of full.wires) {
      yield* connect(w);
      editor.canvas.classList.add('drawing'); // keeps the holes marked between wires, without a flicker
    }
    editor.canvas.classList.remove('drawing');
    // The program, a line at a time as far as the panel shows it.
    yield* move({ x: 1010, y: 330 }, 0.3);
    const lines = full.code.split('\n');
    for (let n = 1; n <= 20; n++) {
      // Whatever is still open is closed below the line being typed, so the sketch is always whole.
      const typed = lines.slice(0, n).join('\n');
      const open = typed.split('{').length - typed.split('}').length;
      const rest = !typed.includes('void setup') ? `\n${BLANK}` : '\n}'.repeat(open) + (typed.includes('void loop') ? '\n' : '\n\nvoid loop() {\n}\n');
      code.value = `${typed}${rest}`;
      yield* wait(0.085);
    }
    code.value = full.code;
    yield* scrollTo(0, 0.3);
    yield* wait(0.5);
    yield* move(centre(document.getElementById('run')), 0.5);
    yield* click(0.1);
    hovering = true;
    yield* wait(0.9);
    yield* move(centre(editor.elements.get(full.ids.button).shadowRoot.querySelector('.cap')), 0.6);
    yield* wait(0.2);
    yield* click(0.3);
    // A click on an empty place closes the button's info box.
    yield* move({ x: 775, y: 480 }, 0.4);
    yield* click(0.07);
    yield* wait(9);
  })();

  window.demo = {
    tick() {
      const { done } = film.next();
      now += 1000 / FPS;
      const due = queue;
      queue = new Map();
      for (const f of due.values()) f(now);
      for (const a of animations()) {
        if (!held.has(a)) {
          a.pause();
          held.add(a);
        }
        const end = a.effect?.getComputedTiming().endTime ?? Infinity;
        a.currentTime = Math.min((a.currentTime ?? 0) + 1000 / FPS, end);
      }
      show();
      const event = (mouse || hovering) && { type: mouse ?? 'mouseMoved', x: at.x, y: at.y };
      mouse = null;
      const on = (id) => editor.elements.get(full.ids[id])?.value && editor.elements.get(full.ids[id]).brightness > 0.6;
      return { done, event, red: on('red') };
    },
  };
}

/** Runs in the page: joins the pictures into one H.264 video. */
async function openVideo({ width, height }, FPS, BITRATE) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource } = await import('/node_modules/mediabunny/dist/modules/src/index.js');
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const pen = canvas.getContext('2d');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: BITRATE, keyFrameInterval: 4, latencyMode: 'quality' });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  let n = 0;
  const base64 = (bytes) => new Promise((done) => Object.assign(new FileReader(), { onload: (e) => done(e.target.result.split(',')[1]) }).readAsDataURL(new Blob([bytes])));
  window.video = {
    async add(png) {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      pen.drawImage(img, 0, 0);
      await source.add(n++ / FPS, 1 / FPS);
    },
    async finish() {
      await output.finalize();
      return base64(new Uint8Array(output.target.buffer));
    },
    still: () => canvas.toDataURL('image/jpeg', 0.86).split(',')[1],
  };
}

const dir = mkdtempSync(join(tmpdir(), 'demo-frames-'));
const { page, close } = await launch(SIZE);
try {
  await page.send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: SCALE, mobile: false });
  // Film what a learner sees: no Mode button, no welcome window.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('uno-teacher', '0'); localStorage.setItem('uno-sim-welcome-v1', '1')` });
  await page.goto(`${APP}?practice`);
  await page.waitFor('window.sim');
  await sleep(1500);
  await page.eval(stage, FPS);
  const file = (i) => join(dir, `${i}.png`);
  let count = 0;
  let still = 0;
  for (; ; count++) {
    const { done, event, red } = await page.eval(() => demo.tick());
    if (done) break;
    if (event) await page.send('Input.dispatchMouseEvent', event.type === 'mouseMoved' ? event : { ...event, button: 'left', buttons: event.type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    if (red && !still) still = count + 12; // the still picture: people crossing on red
    const shot = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file(count), Buffer.from(shot.data, 'base64'));
  }
  if (!still) throw new Error('the red light never came on');
  console.log(`${count} frames, ${(count / FPS).toFixed(1)} s`);

  await page.send('Page.navigate', { url: `${APP}home.html` });
  await sleep(1500);
  await page.eval(openVideo, { width: SIZE.width * SCALE, height: SIZE.height * SCALE }, FPS, BITRATE);
  let picture;
  for (let i = 0; i < count; i++) {
    await page.eval((png) => video.add(png), readFileSync(file(i)).toString('base64'));
    if (i === still) picture = await page.eval(() => video.still());
  }
  const mp4 = Buffer.from(await page.eval(() => video.finish()), 'base64');
  writeFileSync(join(OUT, 'simulator.mp4'), mp4);
  writeFileSync(join(OUT, 'simulator.jpg'), Buffer.from(picture, 'base64'));
  console.log(`simulator.mp4 ${(mp4.length / 1e6).toFixed(2)} MB`);
  if (process.env.KEEP_FRAMES) console.log(dir);
} finally {
  await close();
  if (!process.env.KEEP_FRAMES) rmSync(dir, { recursive: true, force: true });
}
