// Makes the printed lesson handouts: handouts/lesson-01.pdf … lesson-31.pdf
// Run with the dev server on (npm run dev), then:
//   node scripts/make-handout.mjs          all lessons
//   node scripts/make-handout.mjs c03 c08  some lessons
// The text is in src/course/module-1.js and src/course/more-lessons.js. Circuit pictures, part pictures and code come from the simulator.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { launch, APP, sleep } from './lib/browser.mjs';
import { HANDOUTS } from './handout-lessons.mjs';

/** Loads the lesson's finished circuit and returns the area of the screen it fills. */
async function showCircuit(id) {
  const { LESSONS } = await import('/src/course/lessons.js');
  const project = LESSONS[id].circuit();
  await sim.loadProject(project);
  await new Promise((r) => setTimeout(r, 700));
  sim.start();
  // Long enough for a screen to show its first text.
  await new Promise((r) => setTimeout(r, project.parts.some((p) => p.type === 'lcd') ? 2200 : 350));
  // Hide everything drawn over the canvas (hint bar, zoom buttons).
  const canvas = document.querySelector('.canvas');
  for (const e of canvas.parentElement.children) if (e !== canvas) e.style.visibility = 'hidden';
  for (const e of canvas.children) if (!e.classList.contains('world')) e.style.visibility = 'hidden';
  const boxes = [...canvas.querySelectorAll('.parts-layer > *, .wire-layer .wires > *')]
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
  if (!boxes.length) throw new Error('no circuit on the canvas');
  const pad = 10;
  const x = Math.min(...boxes.map((r) => r.left)) - pad, y = Math.min(...boxes.map((r) => r.top)) - pad;
  return {
    clip: { x, y, width: Math.max(...boxes.map((r) => r.right)) + pad - x, height: Math.max(...boxes.map((r) => r.bottom)) + pad - y, scale: 2 },
    code: project.code.trim(),
  };
}

/** Replaces the app with the handout and splits it into A4 pages. Runs in the page. */
async function layOut(L, circuit, code) {
  const { CATALOG } = await import('/src/parts/catalog.js');
  document.querySelectorAll('style, link[rel=stylesheet]').forEach((e) => e.remove());
  for (const el of [document.documentElement, document.body]) { el.removeAttribute('class'); el.removeAttribute('style'); }
  document.title = `Lesson ${L.number}: ${L.name}`;

  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const list = (tag, items, cls = '') => `<${tag} class="${cls}">${items.map((i) => `<li>${i}</li>`).join('')}</${tag}>`;

  // ---- diagrams: shared with the lesson notes on the website ----
  const { draw } = await import('/src/course/handout-draw.js');

  // ---- parts ----
  const holesSvg = `<svg width="110" height="84" viewBox="0 0 160 120"><rect x="8" y="4" width="144" height="112" rx="8" fill="#f1efe8" stroke="#c9c5b8" stroke-width="2"/>${[0, 1, 2, 3, 4, 5].flatMap((c) => [0, 1, 2, 3, 4].map((r) => `<circle cx="${30 + c * 20}" cy="${20 + r * 20}" r="5" fill="#33404a"/>`)).join('')}</svg>`;
  const wiresSvg = (colours) => `<svg width="80" height="60" viewBox="0 0 90 60" fill="none" stroke-width="4" stroke-linecap="round">${colours.map((c, i) => `<path transform="translate(0 ${i * 18})" d="M8 14 C35 0 55 30 82 14" stroke="${c}"/>`).join('')}</svg>`;
  const picture = (kind) => {
    const [type, value] = kind.split(':');
    if (type === 'uno') return ['<wokwi-arduino-uno></wokwi-arduino-uno>', 0.32];
    if (type === 'breadboard') return [holesSvg, 0.95];
    if (type === 'led') return [`<wokwi-led color="${value}"></wokwi-led>`, 1.5];
    if (type === 'leds') return ['<div style="display:flex;gap:4px"><wokwi-led color="green"></wokwi-led><wokwi-led color="yellow"></wokwi-led><wokwi-led color="red"></wokwi-led></div>', 0.95];
    if (type === 'resistor') return [`<wokwi-resistor value="${value}"></wokwi-resistor>`, 1.25];
    if (type === 'button') return ['<sim-button-module></sim-button-module>', 0.95];
    if (type === 'buzzer') return ['<wokwi-buzzer></wokwi-buzzer>', 0.9];
    if (type !== 'wires') return [`<${CATALOG[type].tag}></${CATALOG[type].tag}>`, 'fit'];
    return [wiresSvg(value === '2' ? ['#e8890c', '#222'] : value === 'led' ? ['#e8890c', '#222', '#222'] : ['#e8890c', '#222', '#c0392b']), 1];
  };
  // Eight or more parts: two rows.
  const perRow = L.parts.length > 7 ? Math.ceil(L.parts.length / 2) : L.parts.length;
  const parts = `<div class="parts" style="grid-template-columns:${perRow < L.parts.length ? `repeat(${perRow}, minmax(0,1fr))` : L.parts.map((p) => (p[0] === 'uno' && L.parts.length < 7 ? 'minmax(0,1.5fr)' : 'minmax(0,1fr)')).join(' ')}">${L.parts.map(([kind, name]) => {
    const [inner, full] = picture(kind);
    const scale = full !== 'fit' && perRow > 6 ? full * (kind === 'leds' ? 0.62 : 0.82) : full; // seven cards are narrow
    return `<figure><div class="pic"><div data-scale="${scale}">${inner}</div></div><figcaption>${name}</figcaption></figure>`;
  }).join('')}</div>`;

  const traces = `<svg class="traces" viewBox="0 0 220 120" fill="none" stroke="#14b8b0" stroke-width="2"><path d="M220 20 H150 L130 40 H80 M220 52 H170 L150 72 H110 M220 92 H140 L120 72 M220 112 H185 L170 100"/>
    ${[[80, 40], [110, 72], [120, 72], [170, 100]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#0f3d44"/>`).join('')}</svg>`;

  document.head.insertAdjacentHTML('beforeend', `<style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font: 10.5pt/1.45 "Segoe UI", Arial, sans-serif; color: #1d2b33; background: #fff; width: 210mm; }
    .page { width: 210mm; height: 296.8mm; padding: 13mm 15mm 0; position: relative; overflow: hidden; break-after: page; }
    .page:last-child { break-after: auto; }
    .page:not(:first-child)::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3mm; background: linear-gradient(90deg, #0f3d44 70%, #14b8b0 70%); }
    header { position: relative; overflow: hidden; background: #0f3d44; color: #fff; margin: -13mm -15mm 5mm; padding: 11mm 15mm 7mm; border-bottom: 2.5mm solid #14b8b0; }
    header > :not(.traces) { position: relative; }
    header small { font-size: 9pt; letter-spacing: 2px; text-transform: uppercase; color: #8fe3de; }
    header h1 { font-size: 24pt; line-height: 1.15; margin-top: 1mm; }
    header p { margin-top: 1.5mm; color: #d5eeec; }
    .traces { position: absolute; right: 0; top: 0; width: 72mm; height: 40mm; opacity: .75; }
    section { display: flow-root; }
    h2 { font-size: 12.5pt; color: #0f6b6a; margin: 4.5mm 0 2mm; border-left: 1.6mm solid #14b8b0; padding-left: 2.6mm; line-height: 1.2; }
    .page > section:first-child h2 { margin-top: 0; }
    ul, ol { padding-left: 5.5mm; } li { margin: .6mm 0; }
    ol.num { list-style: none; padding-left: 0; counter-reset: n; }
    ol.num li { counter-increment: n; position: relative; padding-left: 8mm; margin: 1.3mm 0; }
    ol.num li::before { content: counter(n); position: absolute; left: 0; top: .1mm; width: 5mm; height: 5mm; border-radius: 50%; background: #14b8b0; color: #fff; font: 700 8pt/5mm "Segoe UI", sans-serif; text-align: center; }
    .goals { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10mm; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
    .box { border: 1px solid #cfe3e1; background: #f3faf9; border-radius: 2.5mm; padding: 3mm 4mm; }
    .warn { border-color: #f1d39a; background: #fff8e9; }
    .diagram { border: 1px solid #cfe3e1; border-radius: 2.5mm; padding: 2.5mm 4mm; }
    svg { display: block; }
    .parts { display: grid; gap: 2.5mm; }
    figure { text-align: center; font-size: 8.5pt; line-height: 1.3; }
    .pic { height: 25mm; border: 1px solid #dde6e8; border-radius: 2.5mm; display: flex; align-items: center; justify-content: center; overflow: hidden; margin-bottom: 1.2mm; }
    .pic > div { display: flex; justify-content: center; flex: none; }
    .shot { display: block; margin: 0 auto; max-height: 106mm; max-width: 100%; border: 1px solid #dde6e8; border-radius: 2.5mm; }
    pre { font: 10pt/1.45 Consolas, monospace; background: #10242a; color: #e6f4f3; border-radius: 2.5mm; padding: 4mm 5mm; white-space: pre-wrap; }
    pre.long { font-size: 8.6pt; line-height: 1.34; }
    pre.tiny { font-size: 8pt; line-height: 1.27; padding: 3mm 5mm; }
    pre i { font-style: normal; color: #8fb8b5; }
    .levels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }
    .level { border-radius: 2.5mm; padding: 3mm; border-top: 2mm solid; background: #f7f9fa; }
    .level b { display: block; margin-bottom: 1mm; }
    .blank { border-bottom: 1px dotted #9aaab1; height: 6.5mm; }
    .line { border-bottom: 1px dotted #9aaab1; height: 8.2mm; }
    footer { position: absolute; left: 15mm; right: 15mm; bottom: 7mm; display: flex; justify-content: space-between; font-size: 8.5pt; color: #6b7c84; border-top: 1px solid #dde6e8; padding-top: 2mm; }
  </style>`);

  const section = (title, html) => `<section><h2>${title}</h2>${html}</section>`;
  const coloured = esc(code).replace(/\/\/.*$/gm, '<i>$&</i>');
  const lines = code.split('\n').length;
  const levels = [['Easy', '#22a06b'], ['Medium', '#e8890c'], ['Hard', '#e5484d']];
  // 'break' starts a new page; everything else flows onto the next page when it does not fit.
  const blocks = [
    section('Where have you seen it?', `<p>${L.example}</p>`),
    section('By the end you can', list('ul', L.goals, 'goals')),
    section('You need', parts),
    section('The big picture', `<div class="diagram">${draw(L.picture, 680)}</div>`),
    section('Two things to know first', `<div class="cols">${L.know.map(([d, text]) => `<div class="box">${draw(d, 300)}<p>${text}</p></div>`).join('')}</div>`),
    'break',
    section(L.buildTitle ?? 'Build the circuit', `<img class="shot" src="data:image/png;base64,${circuit}">`),
    section('Steps', list('ol', L.steps, 'num')),
    section(L.path[0], `<div class="diagram">${draw(L.path[1], 680)}</div>`),
    section('What the program does', `<div class="diagram">${draw(L.flow, 680)}</div>`),
    'break',
    section('Write the code', `<pre class="${lines > 52 ? 'tiny' : lines > 30 ? 'long' : ''}">${coloured}</pre>`),
    section('Send it to the board', `${list('ol', ['Connect the Arduino to the computer with the USB cable.', 'Open the Arduino IDE.', ...(L.libraries ? [`Open <b>Tools → Manage Libraries</b> and install ${L.libraries.map((l) => `<b>${l}</b>`).join(' and ')}. ${L.libraries.includes('DHT sensor library') ? 'If it asks, choose <b>Install all</b>.' : 'You do this only once.'}`] : []), 'Choose <b>Tools → Board → Arduino Uno</b>.', 'Choose your port under <b>Tools → Port</b>.', 'Click <b>Verify</b>, then <b>Upload</b>, and wait for “Done uploading”.'], 'num')}<p>No kit? Build and run the same circuit in the simulator.</p>`),
    section('What you should see', `<p>${L.see}</p>`),
    section('How it works', list('ul', L.how)),
    section('If it does not work', `<div class="box warn">${list('ul', L.fix)}</div>`),
    section('Stay safe', `<div class="box warn">${list('ul', L.safe)}</div>`),
    section('Your challenge', `<div class="levels">${levels.map(([n, c], i) => `<div class="level" style="border-color:${c}"><b style="color:${c}">${n}</b>${L.challenge[i]}</div>`).join('')}</div>`),
    section('Check yourself', `<ol>${L.quiz.map((q) => `<li>${q}<div class="blank"></div></li>`).join('')}</ol>`),
    section('My notes', '<div class="line"></div>'.repeat(3)),
  ];

  document.body.innerHTML = '';
  const newPage = () => {
    const p = document.createElement('div');
    p.className = 'page';
    document.body.append(p);
    return p;
  };
  let page = newPage();
  page.innerHTML = `<header>${traces}<small>${L.module ?? 'Module 1'} · Lesson ${L.number} · Arduino Uno</small><h1>${L.headline}</h1><p>${L.lead}</p></header>`;
  const limit = () => page.getBoundingClientRect().bottom - 18 * 3.78; // room for the footer
  const shot = new Image();
  shot.src = `data:image/png;base64,${circuit}`;
  await shot.decode();
  // As wide as the page or 106 mm high, whichever comes first; a little smaller above a long list of steps.
  const shotHeight = Math.min(L.steps.length > 7 ? 98 : 106, (180 * shot.naturalHeight) / shot.naturalWidth);
  let spilled = false; // the last page was started because the one before was full
  for (const html of blocks) {
    if (html === 'break') { if (!spilled) page = newPage(); spilled = false; continue; }
    page.insertAdjacentHTML('beforeend', html);
    const el = page.lastElementChild;
    // The circuit picture has no size until it is decoded, so give it one now.
    const img = el.querySelector('img');
    if (img) img.style.height = `${shotHeight}mm`;
    if (el.getBoundingClientRect().bottom > limit() && page.children.length > 1) { page = newPage(); page.append(el); spilled = true; }
  }
  // A page with nothing but note lines is not worth printing.
  if (page.children.length === 1) { page.remove(); page = document.body.lastElementChild; }
  // Scale each part picture to its card, once the parts have drawn themselves.
  await Promise.all([...document.querySelectorAll('.pic *')].map((e) => e.updateComplete));
  await new Promise((r) => setTimeout(r, 300));
  for (const inner of document.querySelectorAll('.pic > div')) {
    const room = inner.parentElement.clientWidth - 12;
    const scale = inner.dataset.scale === 'fit' ? Math.min(1.6, 76 / inner.offsetHeight) : +inner.dataset.scale;
    inner.style.transform = `scale(${Math.min(scale, room / inner.offsetWidth)})`;
  }
  // Fill what is left of the last page with note lines.
  const notes = page.lastElementChild;
  while (notes.querySelector('.line') && notes.getBoundingClientRect().bottom < limit() - 34) notes.insertAdjacentHTML('beforeend', '<div class="line"></div>');

  const pages = [...document.querySelectorAll('.page')];
  pages.forEach((p, i) => p.insertAdjacentHTML('beforeend', `<footer><span>${L.module ?? 'Module 1'} · Lesson ${L.number} · ${L.name}</span><span>Page ${i + 1} of ${pages.length}</span></footer>`));
}

const wanted = process.argv[2] ? process.argv.slice(2) : Object.keys(HANDOUTS);
const { page, close } = await launch({ width: 1600, height: 1000 });
try {
  // The simulator asks for sign-in (src/lms/gate.js). A pretend local session gets past that screen,
  // and the sign-in server is answered here with "sign-in off", so nothing real is ever contacted.
  const project = readFileSync('src/lms/config.js', 'utf8').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*supabase.co*' }] });
  page.ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.method !== 'Fetch.requestPaused') return;
    page.send('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from('{"external":{"google":false}}').toString('base64') });
  });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('uno-sim-welcome-v1','1');
    ${project ? `localStorage.setItem('sb-${project}-auth-token', '{}'); localStorage.setItem('uno-setup-done', '1'); localStorage.setItem('uno-teacher', '0'); localStorage.setItem('uno-simulator', '1');` : ''}` });
  mkdirSync('handouts', { recursive: true });
  for (const id of wanted) {
    await page.goto(new URL('simulator.html', APP) + '?handout=' + id);
    await page.waitFor('window.sim');
    await sleep(800);
    // The start screen (teachers only) or the welcome box may be up: close whichever is there.
    await page.eval(() => document.querySelector('.mode-card.learn')?.click());
    await sleep(400);
    const { clip, code } = await page.eval(showCircuit, id);
    const circuit = (await page.send('Page.captureScreenshot', { format: 'png', clip })).data;
    await page.eval(layOut, HANDOUTS[id], circuit, code);
    await sleep(900);
    const report = await page.eval(() => [...document.querySelectorAll('.page')].map((p) => {
      const foot = p.querySelector('footer').getBoundingClientRect().top;
      const last = p.querySelector('footer').previousElementSibling.getBoundingClientRect().bottom;
      return Math.round(foot - last);
    }));
    const wide = await page.eval(() => [...document.querySelectorAll('.page section *')].filter((e) => !e.closest('.pic') && !e.closest('svg') && e.getBoundingClientRect().right > e.closest('.page').getBoundingClientRect().right - 55).length);
    if (wide) console.log(`  ${wide} elements run past the right margin`);
    const pdf = await page.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
    const file = `handouts/lesson-${String(HANDOUTS[id].number).padStart(2, '0')}.pdf`;
    writeFileSync(file, Buffer.from(pdf.data, 'base64'));
    console.log(file, 'pages:', report.length, 'spare px:', report.join(' '));
  }
} finally {
  await close();
}
