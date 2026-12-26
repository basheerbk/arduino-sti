import '@wokwi/elements';
import { CATALOG, OTHER_NAMES, PALETTE, createPartElement } from './parts/catalog.js';
import { Editor, WIRE_COLORS, cleanProject } from './editor/editor.js';
import { buildNetlist } from './circuit/netlist.js';
import { BOARDS, boardPart, currentBoard, setBoard } from './boards.js';
import { Engine } from './sim/engine.js';
import { PROJECTS, DEFAULT_PROJECT } from './projects.js';
import { fileTabs, cleanFiles } from './ui/file-tabs.js';
import { createCodeEditor } from './ui/code-editor.js';
import { h, modal, confirmBox, toast, encodeProject, decodeProject } from './ui/dialogs.js';
import { icon, renderIcons } from './ui/icons.js';
import { lessonId, startLesson, chooseMode, teaching, TRIAL_PARTS } from './course/lesson.js';
import { LESSONS } from './course/lessons.js';
import { me, accountMenu, simulatorOnly } from './lms/top-bar.js';
import { isTeacher, trial, simulatorPage, leaving, own } from './lms/gate.js';

// The tab's own title; the page's <title> keeps the site's name for sharing apps (see simulator.html).
document.title = 'Simulator · MakerShop';

const $ = (id) => document.getElementById(id);
// A lesson keeps its own saved work, so it never overwrites the free-practice project; so does teaching it.
const STORAGE_KEY = own(lessonId ? `uno-sim-${teaching ? 'teach' : 'lesson'}-${lessonId}` : 'uno-sim-project-v2');
const LAYOUT_KEY = 'uno-sim-layout';
const WELCOME_KEY = 'uno-sim-welcome-v1';
const SKIP_START_KEY = 'uno-sim-skip-start'; // set by scripts that need the bare simulator

const EMPTY_SKETCH = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;

let engine = null;
let dirty = false;
let lastProblems = [];
let runtimeProblem = null;
let view = 'circuit';
const phone = matchMedia('(max-width: 760px)');

renderIcons();

// ======================================================================= Circuit editor

const editor = new Editor($('canvas'), {
  onChange() {
    dirty = true;
    save();
  },
  onSelect: renderInspector,
  onInteract(part, key, value, isProp) {
    engine?.interact(part.id, key, value);
    if (!isProp) return;
    if (editor.selection?.id === part.id) renderInspector(editor.selection);
    save();
  },
  onHover(info) {
    const tip = $('pinTip');
    if (!info) return (tip.hidden = true);
    tip.textContent = pinLabel(info.part, info.pin);
    tip.style.left = `${info.x + 14}px`;
    tip.style.top = `${info.y - 30}px`;
    tip.hidden = false;
  },
});

function pinLabel(part, pin) {
  if (part.type === 'uno') {
    const n = BOARDS.uno.pinNumber(pin);
    if (n !== null && n < 14) return `Arduino D${n}${BOARDS.uno.pwmFreq(n) ? ' (PWM ~)' : ''}${n === 2 || n === 3 ? ' · interrupt' : ''}`;
    if (pin.startsWith('GND')) return 'Arduino GND';
    if (pin.endsWith('.2')) return `Arduino ${pin.slice(0, 2)} (${pin.startsWith('A4') ? 'SDA' : 'SCL'})`;
    if (pin === 'A4') return 'Arduino A4 (SDA)';
    if (pin === 'A5') return 'Arduino A5 (SCL)';
    return `Arduino ${pin}`;
  }
  if (part.type === 'esp32') {
    const board = BOARDS.esp32;
    const n = board.pinNumber(pin);
    if (n === null) return pin.startsWith('GND') ? 'ESP32 GND' : `ESP32 ${pin}`;
    const notes = [!board.canOutput(n) && 'input only', board.analogPin(n) >= 0 && 'analog', n === 2 && 'built-in LED', n === 21 && 'SDA', n === 22 && 'SCL'];
    return [`ESP32 GPIO${n}`, ...notes.filter(Boolean)].join(' · ');
  }
  if (part.type === 'breadboard') return `Breadboard ${pin}`;
  const { label, pinNames } = CATALOG[part.type];
  const names = pinNames ?? { A: 'Anode (+)', C: 'Cathode (–)', VCC: 'VCC (+5V)' };
  return `${label} · ${names[pin] ?? pin}`;
}

// ======================================================================= Code editor

const code = createCodeEditor($('codeHost'), {
  doc: EMPTY_SKETCH,
  onChange() {
    dirty = true;
    if (engine) $('runNote').hidden = false;
    if (runtimeProblem) {
      runtimeProblem = null;
      renderProblems();
    }
    save();
  },
  onCheck(res) {
    lastProblems = res.ok ? [] : res.errors;
    renderProblems();
  },
  onRun: () => (engine ? restart() : start()),
  onSave: () => saveFile(),
});

fileTabs($('fileTabs'), code, () => {
  dirty = true;
  if (engine) $('runNote').hidden = false;
  save();
});

/** Where a problem is: "line 12", or "pitches.h:12" in another tab. */
const placeOf = (p) => (p.file ? `${p.file}:${p.line}` : `line ${p.line}`);

function renderProblems(open) {
  const list = runtimeProblem ? [...lastProblems, { ...runtimeProblem, runtime: true }] : lastProblems;
  const badge = $('problemsBadge');
  const box = $('problems');
  const n = list.length;
  badge.className = `badge ${n ? 'err' : 'ok'}`;
  badge.innerHTML = `${icon(n ? 'alert' : 'check', 13)}<span class="txt">${n ? `${n} problem${n > 1 ? 's' : ''}` : 'No problems'}</span>`;
  box.innerHTML = '';
  for (const p of list) {
    const row = h('button', `problem${p.runtime ? ' runtime' : ''}`, h('span', 'ln', p.runtime ? `${placeOf(p)} ⚡` : placeOf(p)), h('span', null, p.runtime ? `Runtime error: ${p.message}` : p.message));
    row.onclick = () => code.goto(p.line, p.col ?? 1, p.file);
    box.append(row);
  }
  $('codeBadge').hidden = !n;
  $('codeBadge').textContent = n;
  if (!n) box.hidden = true;
  else if (open) box.hidden = false;
}
$('problemsBadge').addEventListener('click', () => {
  if (!lastProblems.length && !runtimeProblem) return;
  $('problems').hidden = !$('problems').hidden;
});

// ======================================================================= Palette

let wireTool = false;

/** In the free lesson: something that comes with the course was pressed. */
function offerCourse() {
  const later = h('button', 'btn', 'Not now');
  const see = h('button', 'btn primary', 'See the course');
  const m = modal(
    [
      h('p', 'confirm-text', 'Lesson 1 is free, with an LED, a resistor, a breadboard and wires to try. The full course opens every part, all the examples and circuits of your own.'),
      h('div', 'modal-actions', later, see),
    ],
    { title: 'This comes with the course', className: 'small' },
  );
  later.onclick = () => m.close();
  see.onclick = () => (location.href = simulatorPage(`/?class=${lessonId}`));
}
if (trial) {
  // Before the buttons' own actions, which are never reached.
  for (const id of ['examplesBtn', 'newProject', 'openProject']) {
    $(id).addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      offerCourse();
    }, true);
  }
}

function buildPalette() {
  const pal = $('palette');
  for (const group of PALETTE) {
    const section = h('section', 'pal-group');
    const grid = h('div', 'pal-grid');
    section.append(h('h3', null, group.title), grid);
    for (const type of group.types) {
      const item = h('div', 'pal-item');
      item.dataset.type = type;
      const thumb = h('div', 'pal-thumb');
      const label = h('div', 'pal-label');
      if (type === 'wire') {
        label.textContent = 'Jumper Wire';
        item.dataset.search = 'jumper wire cable';
        thumb.innerHTML = `<svg width="52" height="34" viewBox="0 0 52 34"><path d="M5 28 C 14 2, 36 2, 47 25" stroke="#e53935" stroke-width="3.5" fill="none" stroke-linecap="round"/><rect x="1" y="26" width="8" height="6" rx="1" fill="#222"/><rect x="43" y="23" width="8" height="6" rx="1" fill="#222"/></svg>`;
        item.title = 'Click, then click two pins to connect them';
        item.addEventListener('click', () => {
          if (engine) return;
          toggleWireTool();
          if (phone.matches) setView('circuit');
        });
      } else {
        const def = CATALOG[type];
        label.textContent = def.label;
        item.dataset.search = `${def.label} ${type} ${def.hint ?? ''} ${OTHER_NAMES[type] ?? ''}`.toLowerCase();
        item.title = def.hint ?? def.label;
        const el = createPartElement(type, { ...def.defaults });
        thumb.append(el);
        fitInto(el, thumb);
        const locked = trial && !TRIAL_PARTS.includes(type);
        item.draggable = !locked;
        if (locked) {
          item.classList.add('needs-course');
          item.title = `${def.label} comes with the course`;
          item.insertAdjacentHTML('afterbegin', icon('lock', 14));
        }
        item.addEventListener('dragstart', (e) => {
          if (engine) {
            e.preventDefault();
            return toast('Stop the simulation to change the circuit');
          }
          e.dataTransfer.setData('text/part-type', type);
        });
        item.addEventListener('click', () => {
          if (locked) return offerCourse();
          if (engine) return toast('Stop the simulation to change the circuit');
          const c = editor.viewCenter();
          const n = editor.project.parts.length % 5;
          editor.addPart(type, c.x + n * 20 - 40, c.y + n * 20 - 40);
          if (phone.matches) {
            setView('circuit');
            toast(`Added ${def.label} — drag it into place`);
          }
        });
      }
      item.append(thumb, label);
      grid.append(item);
    }
    pal.append(section);
  }
  pal.append(h('div', 'pal-empty', 'No parts match'));
  pal.lastChild.hidden = true;
}

/** Scales a part element to fit its thumbnail box. */
function fitInto(el, box, pad = 6) {
  (el.updateComplete ?? Promise.resolve()).then(() =>
    requestAnimationFrame(() => {
      const bw = box.clientWidth || 70;
      const bh = box.clientHeight || 44;
      if (!el.offsetWidth) {
        // Not on screen yet (a lesson hides some parts): fit it when it first shows.
        new ResizeObserver((_, seen) => {
          if (!el.offsetWidth) return;
          seen.disconnect();
          fitInto(el, box, pad);
        }).observe(box);
        return;
      }
      const s = Math.min((bw - pad) / el.offsetWidth, (bh - pad) / el.offsetHeight, 1.4);
      el.style.setProperty('--s', s);
    }),
  );
}

$('palSearch').addEventListener('input', (e) => {
  const words = e.target.value.toLowerCase().split(/[\s-]+/).filter(Boolean); // so "7 segment" finds 7-Segment
  document.querySelector('.palette').classList.toggle('searching', words.length > 0);
  let any = false;
  for (const section of document.querySelectorAll('.pal-group')) {
    let shown = 0;
    for (const item of section.querySelectorAll('.pal-item')) {
      const ok = words.every((w) => item.dataset.search.includes(w));
      item.hidden = !ok;
      if (ok) shown++;
    }
    section.hidden = !shown;
    any ||= shown > 0;
  }
  document.querySelector('.pal-empty').hidden = any;
});

function toggleWireTool(on = !wireTool) {
  wireTool = on;
  document.querySelector('.pal-item[data-type="wire"]')?.classList.toggle('active', on);
  if (on) editor.select(null);
  renderInspector(editor.selection);
}

// ======================================================================= Inspector

function renderInspector(sel) {
  if (sel) wireTool = false;
  document.querySelector('.pal-item[data-type="wire"]')?.classList.toggle('active', wireTool);
  const inspector = $('inspector');
  inspector.innerHTML = '';

  if (wireTool && !sel) {
    inspector.hidden = false;
    inspector.append(
      h('h4', null, 'Jumper Wire'),
      h('p', 'desc', 'Click a pin, then another pin to connect them. Click empty space to add a bend. Esc or right-click cancels.'),
      h('label', 'muted small', 'Wire color'),
      swatches(editor.wireColor, (c) => {
        editor.wireColor = c;
        renderInspector(null);
      }),
    );
    setHint(phone.matches ? 'Tap a pin, then another pin.' : 'Click a pin to start a wire.');
    return;
  }
  if (!sel) {
    inspector.hidden = true;
    setHint(
      phone.matches
        ? engine
          ? 'Tap buttons and sensors to interact'
          : 'Tap a pin to wire · drag to move · pinch to zoom'
        : engine
          ? 'Running — click buttons and sensors to interact. Select a sensor to change its reading.'
          : 'Drag parts from the left · click a pin to start a wire · R rotates · Delete removes · Ctrl+Z undoes',
    );
    return;
  }
  inspector.hidden = false;

  if (sel.kind === 'wire') {
    const w = editor.project.wires.find((x) => x.id === sel.id);
    if (!w) return (inspector.hidden = true);
    const from = pinLabel(editor.part(w.from.part), w.from.pin);
    const to = pinLabel(editor.part(w.to.part), w.to.pin);
    const del = h('button', 'btn small danger');
    del.innerHTML = `${icon('trash', 14)} Delete wire`;
    del.disabled = !!engine;
    del.onclick = () => editor.removeWire(w.id);
    inspector.append(
      h('h4', null, 'Wire'),
      h('p', 'desc', `${from}  →  ${to}`),
      h('label', 'muted small', 'Color'),
      swatches(w.color, (c) => {
        editor.wireColor = c;
        editor.setWireColor(w.id, c);
        renderInspector(sel);
      }),
      h('div', 'actions', del),
    );
    setHint('');
    return;
  }

  const part = editor.part(sel.id);
  if (!part) return (inspector.hidden = true);
  const def = CATALOG[part.type];
  const title = h('h4', null, def.label);
  if (engine && def.live?.length) title.append(h('span', 'live-tag', 'LIVE'));
  inspector.append(title);
  if (def.hint) inspector.append(h('p', 'desc', def.hint));

  for (const ctl of [...(def.props ?? []), ...(def.live ?? [])]) {
    const row = h('div', 'row');
    const value = part.props[ctl.key];
    if (ctl.type === 'select') {
      const select = document.createElement('select');
      for (const opt of ctl.options) {
        const [val, text] = Array.isArray(opt) ? opt : [opt, opt];
        const o = new Option(text, JSON.stringify(val));
        o.selected = val === value;
        select.add(o);
      }
      select.onchange = () => {
        editor.setProp(part.id, ctl.key, JSON.parse(select.value));
        engine?.invalidate();
      };
      row.append(h('label', null, ctl.label), select);
    } else if (ctl.type === 'range') {
      const out = h('span', null, String(value));
      const input = document.createElement('input');
      Object.assign(input, { type: 'range', min: ctl.min, max: ctl.max, step: ctl.step, value });
      input.oninput = () => {
        out.textContent = input.value;
        part.props[ctl.key] = Number(input.value);
        const el = editor.elements.get(part.id);
        def.apply?.(el, part.props);
        el.setState?.(def.view?.(part.props, editor.runtime.get(part.id)) ?? { [ctl.key]: part.props[ctl.key] });
        engine?.invalidate();
      };
      input.onchange = () => save();
      row.append(h('label', null, ctl.label, out), input);
    } else if (ctl.type === 'checkbox') {
      row.className = 'row check';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!value;
      input.id = `chk-${ctl.key}`;
      input.onchange = () => {
        part.props[ctl.key] = input.checked;
        editor.elements.get(part.id).setState?.({ [ctl.key]: input.checked });
        engine?.invalidate();
        save();
      };
      const lab = h('label', null, ctl.label);
      lab.htmlFor = input.id;
      row.append(input, lab);
    } else if (ctl.type === 'button') {
      const b = h('button', 'btn', ctl.label);
      b.onclick = () => {
        ctl.act?.(editor.runtime.get(part.id));
        editor.interact(part, ctl.key, true);
      };
      row.append(b);
    }
    inspector.append(row);
  }

  if (!(part.type in BOARDS)) {
    const rot = h('button', 'btn small');
    rot.innerHTML = `${icon('rotate', 14)} Rotate`;
    rot.title = 'Rotate (R)';
    const del = h('button', 'btn small danger');
    del.innerHTML = `${icon('trash', 14)} Delete`;
    del.title = 'Delete (Del)';
    rot.disabled = del.disabled = !!engine;
    rot.onclick = () => editor.rotatePart(part.id);
    del.onclick = () => editor.removePart(part.id);
    inspector.append(h('div', 'actions', rot, del));
  }
  setHint('');
}

function swatches(current, onPick) {
  const box = h('div', 'swatches');
  for (const c of WIRE_COLORS) {
    const b = h('button', `swatch${c === current ? ' active' : ''}`);
    b.style.background = c;
    b.title = c;
    b.onclick = () => onPick(c);
    box.append(b);
  }
  return box;
}

function setHint(text) {
  $('hint').textContent = text;
}

// ======================================================================= Projects

const projectName = $('projectName');

function currentProject() {
  const files = code.names.length ? { files: code.files } : {}; // the extra tabs
  return { version: 2, name: projectName.value.trim() || 'Untitled project', code: code.value, ...files, ...editor.toJSON() };
}

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentProject()));
    } catch {}
  }, 300);
}

/** Opens a project. It may come from a share link or a file, so only checked parts and wires are used. */
async function loadProject(p, name) {
  const circuit = cleanProject(p);
  setBoard(boardPart(circuit)?.type); // before the code goes in, so it is checked for this board
  clearTimeout(saveTimer);
  if (engine) stop();
  projectName.value = (typeof p?.name === 'string' ? p.name : name ?? 'Untitled project').slice(0, 100);
  code.load(typeof p?.code === 'string' ? p.code : EMPTY_SKETCH, cleanFiles(p?.files));
  runtimeProblem = null;
  clearSerial();
  await editor.load(circuit);
  requestAnimationFrame(() => editor.fit());
  dirty = false;
  save();
  renderInspector(null);
}

async function confirmReplace(what) {
  if (!dirty) return true;
  return confirmBox(`${what}\nYour current project will be replaced — use Save first if you want to keep a copy.`, {
    title: 'Replace current project?',
    ok: 'Replace',
  });
}

projectName.addEventListener('input', () => {
  dirty = true;
  save();
});
projectName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') projectName.blur();
});

$('newProject').addEventListener('click', async () => {
  if (!(await confirmReplace('Start a new empty project?'))) return;
  const type = await chooseBoard();
  if (!type) return;
  await loadProject({ name: 'Untitled project', code: EMPTY_SKETCH, parts: [{ id: type, type, x: 300, y: 300, rot: 0, props: {} }], wires: [] });
  toast('New project');
});

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'arduino-project';
}

function saveFile() {
  const p = currentProject();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
  a.download = `${slug(p.name)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  dirty = false;
  toast(`Downloaded ${a.download}`, 'ok');
}
$('saveProject').addEventListener('click', saveFile);

$('openProject').addEventListener('click', () => $('projectFile').click());
$('projectFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.ino')) {
      code.value = text;
      dirty = true;
      save();
      toast(`Loaded ${file.name} into the code editor (circuit unchanged)`, 'ok');
      return;
    }
    if (/\.(h|hpp|cpp|c)$/i.test(file.name)) {
      const [name] = Object.keys(cleanFiles({ [file.name]: text }));
      if (!name) throw new Error('its name or size does not fit a tab');
      const old = code.names.includes(name) ? code.text(name) : '';
      if (old.trim() && old !== text && !(await confirmBox(`The tab ${name} gets the text of this file. What is in it now will be gone.`, { title: `Replace ${name}?`, ok: 'Replace' }))) return;
      code.add(name, text);
      dirty = true;
      save();
      toast(`Added ${name} as a tab`, 'ok');
      return;
    }
    const p = JSON.parse(text);
    if (!Array.isArray(p.parts) || !Array.isArray(p.wires)) throw new Error('not a simulator project file');
    if (!(await confirmReplace(`Open "${file.name}"?`))) return;
    await loadProject(p, file.name.replace(/\.json$/i, ''));
    toast(`Opened ${file.name}`, 'ok');
  } catch (err) {
    toast(`Could not open ${file.name}: ${err.message}`, 'error', 4000);
  }
});

/** New project: which board? Resolves to its type, or null if closed. */
function chooseBoard() {
  return new Promise((resolve) => {
    let picked = null;
    const buttons = Object.values(BOARDS).map((board) => {
      const b = h('button', `btn${board === currentBoard() ? ' primary' : ''}`, board.name);
      b.onclick = () => {
        picked = board.type;
        m.close();
      };
      return b;
    });
    const m = modal([h('p', 'confirm-text', 'Which board is this project for?'), h('div', 'modal-actions', ...buttons)], {
      title: 'New project',
      className: 'small',
      onClose: () => resolve(picked),
    });
  });
}

// ---------- share link

$('shareProject').addEventListener('click', async () => {
  let url;
  try {
    // Shared from the teachers' address, it should still open on the learners' one.
    url = `${location.origin.replace('://teach.', '://')}/?practice#p=${await encodeProject(currentProject())}`;
  } catch {
    return toast('Sharing needs a newer browser', 'error');
  }
  const input = h('input');
  input.value = url;
  input.readOnly = true;
  const copy = h('button', 'btn primary');
  copy.innerHTML = `${icon('copy', 14)} Copy`;
  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied to the clipboard', 'ok');
    } catch {
      input.select();
      toast('Press Ctrl+C to copy the link');
    }
  };
  copy.onclick = doCopy;
  modal(
    [
      h('p', 'confirm-text', 'Anyone who can use the full simulator gets a copy of your circuit and code from this link. The project lives inside the link itself — nothing is uploaded.'),
      h('div', 'share-row', input, copy),
    ],
    { title: 'Share project', className: 'small' },
  );
  input.addEventListener('focus', () => input.select());
  doCopy();
});

// ---------- examples gallery

function openGallery() {
  const grid = h('div', 'gallery');
  for (const name of Object.keys(PROJECTS)) {
    const p = PROJECTS[name]();
    const kinds = [...new Set(p.parts.map((x) => x.type).filter((t) => !(t in BOARDS) && t !== 'breadboard' && t !== 'resistor'))];
    const main = kinds[kinds.length > 1 && kinds[0] === 'lcd' ? 1 : 0] ?? 'led';
    const desc = (/^\/\/\s*(.+)$/m.exec(p.code)?.[1] ?? '').replace(/\.$/, '');
    const thumb = h('div', 'card-thumb');
    const el = createPartElement(main, { ...CATALOG[main].defaults });
    thumb.append(el);
    const card = h(
      'button',
      'card',
      thumb,
      h('div', 'card-body', h('h3', null, name), h('p', null, desc), h('div', 'chips', ...kinds.map((k) => h('span', 'chip', CATALOG[k].label)))),
    );
    card.onclick = async () => {
      m.close();
      if (!(await confirmReplace(`Load the "${name}" example?`))) return;
      await loadProject(PROJECTS[name](), name);
      toast(`Loaded “${name}” — press Start Simulation`, 'ok');
    };
    grid.append(card);
  }
  const m = modal([h('p', 'gallery-intro', 'Each example is a ready circuit with its sketch. Pick one, then press Start Simulation.'), grid], {
    title: 'Examples',
    wide: true,
  });
  for (const t of m.el.querySelectorAll('.card-thumb')) fitInto(t.firstChild, t, 18);
}
$('examplesBtn').addEventListener('click', openGallery);
$('lessonsBtn').hidden = !isTeacher;
$('lessonsBtn').addEventListener('click', () => chooseMode());

// ======================================================================= Simulation

function setRunUi(running) {
  const btn = $('run');
  btn.classList.toggle('running', running);
  btn.innerHTML = running ? `${icon('stop', 15)}<span class="lbl">Stop</span>` : `${icon('play', 16)}<span class="lbl">Start Simulation</span>`;
  btn.title = running ? 'Stop the simulation' : 'Start the simulation (Ctrl+Enter)';
  $('restart').hidden = !running;
  $('runPill').hidden = !running;
  $('runPill').classList.remove('error');
  $('stage').classList.toggle('running', running);
  $('runNote').hidden = true;
  document.querySelector('.palette').classList.toggle('locked-palette', running);
}

function start() {
  if (engine) stop();
  const res = code.check();
  if (!res.ok) {
    renderProblems(true);
    const btn = $('run');
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
    const n = res.errors.length;
    toast(`Fix ${n === 1 ? 'the problem' : `${n} problems`} in the sketch first`, 'error');
    if (phone.matches) setView('code');
    code.goto(res.errors[0].line, res.errors[0].col, res.errors[0].file);
    return;
  }
  runtimeProblem = null;
  code.clearRuntimeError();
  renderProblems();
  if (phone.matches && view === 'code') setView('circuit');
  run(res);
}

function run(program) {
  clearSerial();
  const netlist = buildNetlist(editor.project, { pins: (p) => editor.pins(p) });
  const boardEl = editor.elements.get(boardPart(editor.project).id);
  let speedAvg = 1;
  let prevSec = 0;
  let hintShown = false;
  engine = new Engine({
    program,
    project: editor.project,
    netlist,
    elements: editor.elements,
    state: editor.runtime,
    onSerial(text, at) {
      $('baud').textContent = `${engine.mcu.Serial.baud || 9600} baud`;
      onSerial(text, at);
    },
    onWarnings: showWarnings,
    onError(err) {
      runtimeProblem = err;
      code.showRuntimeError(err);
      renderProblems(true);
      toast(`Runtime error, ${placeOf(err)}: ${err.message}`, 'error', 5000);
      stop();
      $('runPill').hidden = false;
      $('runPill').classList.add('error');
      $('simTime').textContent = `Stopped · ${placeOf(err)}`;
    },
    onFrame(eng, dt) {
      boardEl.ledTX = performance.now() < txUntil;
      setTone(eng.tone ?? 0);
      const sec = eng.seconds;
      if (dt > 0) speedAvg = speedAvg * 0.95 + ((sec - prevSec) / (dt / 1000)) * 0.05;
      prevSec = sec;
      const pct = Math.round(speedAvg * 100);
      $('simTime').textContent = `${sec.toFixed(1)} s${pct < 95 ? ` · ${pct}%` : ''}`;
      if (!hintShown && eng.mcu.serialWithoutBegin) {
        hintShown = true;
        const hintEl = $('serialHint');
        hintEl.innerHTML = 'Your sketch prints to Serial, but <code>Serial.begin(9600);</code> is never called — add it to <code>setup()</code>.';
        hintEl.hidden = false;
      }
    },
  });
  boardEl.ledPower = true;
  editor.setLocked(true);
  setRunUi(true);
  engine.start();
  renderInspector(editor.selection);
}

function stop() {
  if (!engine) return;
  engine.stop();
  engine = null;
  setTone(0);
  showWarnings([]);
  editor.setLocked(false);
  setRunUi(false);
  // Rebuild the parts so every LED, display and motor goes back to its idle look.
  const sel = editor.selection;
  editor.load(editor.toJSON(), { keepHistory: true }).then(() => {
    if (sel) editor.select(sel);
    renderInspector(editor.selection);
  });
}

function restart() {
  stop();
  start();
}

$('run').addEventListener('click', () => (engine ? stop() : start()));
$('restart').addEventListener('click', restart);

function showWarnings(list) {
  const box = $('warnings');
  box.hidden = !list.length;
  box.innerHTML = '';
  for (const w of list) box.append(h('div', null, `⚠ ${w}`));
}

// ======================================================================= Serial monitor

const serialOut = $('serialOut');
let serialText = '';
let atLineStart = true;
let txUntil = 0;
let serialPending = false;
const MAX_SERIAL = 40000;

function onSerial(text, at) {
  txUntil = performance.now() + 60;
  text = text.replace(/\r/g, '');
  if ($('timestamps').checked) {
    const ts = `${(at ?? engine?.seconds ?? 0).toFixed(3).padStart(8)} → `;
    let out = '';
    for (const ch of text) {
      if (atLineStart) out += ts;
      out += ch;
      atLineStart = ch === '\n';
    }
    text = out;
  } else if (text.length) atLineStart = text.endsWith('\n');
  if (phone.matches && view !== 'serial' && text.trim()) $('serialDot').hidden = false;
  serialText += text;
  if (serialText.length > MAX_SERIAL) serialText = serialText.slice(-MAX_SERIAL * 0.75);
  if (!serialPending) {
    serialPending = true;
    requestAnimationFrame(flushSerial);
  }
}

function flushSerial() {
  serialPending = false;
  serialOut.textContent = serialText;
  if ($('autoscroll').checked) serialOut.scrollTop = serialOut.scrollHeight;
}

function clearSerial() {
  serialText = '';
  atLineStart = true;
  serialOut.textContent = '';
  $('serialHint').hidden = true;
}

$('serialForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('serialInput');
  if (!engine) return toast('Start the simulation first, then send serial data');
  const end = { nl: '\n', none: '', crlf: '\r\n' }[$('lineEnding').value];
  engine.sendSerial(input.value + end);
  input.value = '';
});
$('clearSerial').addEventListener('click', clearSerial);

// ======================================================================= Buzzer sound

let audio = null;
let soundOn = false;

$('sound').addEventListener('click', () => {
  soundOn = !soundOn;
  const b = $('sound');
  b.innerHTML = icon(soundOn ? 'soundOn' : 'soundOff');
  b.classList.toggle('on', soundOn);
  b.title = `Buzzer sound: ${soundOn ? 'on' : 'off'}`;
  if (soundOn && !audio) {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    audio = { ctx, osc, gain };
  }
  if (!soundOn) setTone(0);
  toast(soundOn ? 'Buzzer sound on' : 'Buzzer sound off');
});

function setTone(freq) {
  if (!audio) return;
  const t = audio.ctx.currentTime;
  if (soundOn && freq > 0) {
    audio.osc.frequency.setTargetAtTime(freq, t, 0.005);
    audio.gain.gain.setTargetAtTime(0.04, t, 0.005);
  } else {
    audio.gain.gain.setTargetAtTime(0, t, 0.005);
  }
}

// ======================================================================= Layout: panels & resizing

const layout = $('layout');
const prefs = (() => {
  try {
    return JSON.parse(localStorage.getItem(LAYOUT_KEY)) ?? {};
  } catch {
    return {};
  }
})();
const savePrefs = () => localStorage.setItem(LAYOUT_KEY, JSON.stringify(prefs));
if (prefs.sideW) layout.style.setProperty('--side-w', `${prefs.sideW}px`);
if (prefs.serialH) $('serialPanel').style.flexBasis = `${prefs.serialH}px`;
if (prefs.codeHidden) layout.classList.add('code-hidden');
$('toggleCode').classList.toggle('on', !layout.classList.contains('code-hidden'));

$('toggleCode').addEventListener('click', () => {
  layout.classList.toggle('code-hidden');
  const hidden = layout.classList.contains('code-hidden');
  $('toggleCode').classList.toggle('on', !hidden);
  prefs.codeHidden = hidden;
  savePrefs();
});

function dragResize(handle, onMove) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    document.body.classList.add('resizing');
    const move = (ev) => onMove(ev);
    const up = () => {
      handle.classList.remove('dragging');
      document.body.classList.remove('resizing');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      savePrefs();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
}
dragResize($('vsplit'), (e) => {
  const w = Math.round(Math.min(Math.max(window.innerWidth - e.clientX, 300), window.innerWidth * 0.6));
  layout.style.setProperty('--side-w', `${w}px`);
  prefs.sideW = w;
});
dragResize($('hsplit'), (e) => {
  const side = $('side').getBoundingClientRect();
  const hgt = Math.round(Math.min(Math.max(side.bottom - e.clientY - 8, 110), side.height - 160));
  $('serialPanel').style.flexBasis = `${hgt}px`;
  prefs.serialH = hgt;
});

$('zoomIn').addEventListener('click', () => editor.zoomBy(1.2));
$('zoomOut').addEventListener('click', () => editor.zoomBy(1 / 1.2));
$('zoomFit').addEventListener('click', () => editor.fit());

// ======================================================================= Help & welcome

function openHelp() {
  const esp32 = currentBoard().type === 'esp32';
  const libs = [
    [esp32 ? 'ESP32Servo.h' : 'Servo.h', 'Servo · attach, write, read'],
    ['LiquidCrystal_I2C.h', 'LCD 16×2 · init, backlight, setCursor, print, createChar'],
    ['DHT.h', 'DHT11 · begin, readTemperature, readHumidity'],
    ['Stepper.h', 'Stepper · setSpeed, step'],
    ['NewPing.h', 'HC-SR04 · ping_cm, ping_median'],
    ['Keypad.h', 'Keypad 4×4 · getKey, isPressed, waitForKey'],
    ['SevSeg.h', '7-segment displays · begin, setNumber, refreshDisplay'],
    ['Adafruit_SSD1306.h', 'OLED · begin, clearDisplay, print, drawCircle, display'],
    ['Adafruit_NeoPixel.h', 'NeoPixels · begin, setPixelColor, fill, rainbow, show'],
    ['IRremote.hpp', 'IR receiver · begin, decode, resume'],
    ['Wire.h', 'I2C · beginTransmission, write, endTransmission'],
    ...(esp32
      ? [
          ['Preferences.h', 'Values that stay after a reset · begin, putInt, getInt'],
          ['Ticker.h', 'Calls a function again and again · attach, once, detach'],
        ]
      : []),
    ['EEPROM.h', 'Memory that stays after a reset · read, write, put, get'],
  ];
  const keys = [
    ['Ctrl + Enter', 'Start / restart the simulation'],
    ['Ctrl + S', 'Download the project'],
    ['Ctrl + Z / Ctrl + Y', 'Undo / redo circuit changes'],
    ['R', 'Rotate the selected part'],
    ['Delete', 'Remove the selected part or wire'],
    ['Esc', 'Cancel the wire you are drawing'],
    ['Mouse wheel', 'Zoom · drag empty space to pan'],
    ['Ctrl + Space', 'Code suggestions'],
  ];
  const licences = h('a', null, 'All open-source licences');
  licences.href = '/licenses.txt';
  licences.target = '_blank';
  const box = h(
    'div',
    'help',
    h('h3', null, 'How it works'),
    h('p', null, 'Your sketch runs right here in the browser, with nothing to install or upload. The simulator understands the Arduino language and the libraries for the parts in this kit, and checks your code as you type. Use + next to sketch.ino to add more files, such as pitches.h. An int is 16-bit on the Uno and 32-bit on the ESP32, like on the real boards. Wi-Fi and Bluetooth are not simulated.'),
    h('h3', null, `Libraries you can #include on the ${currentBoard().name}`),
    h('div', 'lib-grid', ...libs.map(([n, d]) => h('div', 'lib', h('b', null, n), d))),
    h('h3', null, 'Built in'),
    h('p', null, 'pinMode, digitalWrite/Read, analogRead/Write (PWM), delay, millis, micros, tone, pulseIn, attachInterrupt, map, constrain, random, math functions, Serial (print, read, parseInt…), String and sprintf. From C++: arrays, structs, classes, pointers, references, enums and simple templates.'),
    esp32 ? h('p', null, 'Only on the ESP32: Serial.printf, ledcWrite, dacWrite, touchRead, deep sleep, and FreeRTOS tasks, queues, semaphores and timers.') : null,
    h('h3', null, 'Not available'),
    h('p', null, 'Other libraries, SD cards, SPI and timer interrupts (ISR). The simulator tells you when something isn’t supported.'),
    h('h3', null, 'Keyboard'),
    h('div', 'keys', ...keys.flatMap(([k, d]) => [h('span', null, ...k.split(' / ').flatMap((x, i) => [i ? ' / ' : '', h('kbd', null, x)])), h('span', null, d)])),
    h('p', 'credits', 'Many part drawings are from wokwi-elements, © 2020 Uri Shaked, MIT licence. ', licences),
  );
  modal(box, { title: 'Help' });
}
$('helpBtn').addEventListener('click', openHelp);

function showWelcome() {
  const go = h('button', 'btn primary', 'Browse examples');
  const later = h('button', 'btn', 'Start building');
  const step = (n, title, text) => h('div', 'step', h('span', 'n', String(n)), h('b', null, title), h('span', null, text));
  const m = modal(
    h(
      'div',
      'welcome',
      h('h2', null, 'Welcome to the Uno Simulator'),
      h('p', null, 'Build circuits with the parts from your kit and run Arduino code instantly — right in the browser.'),
      h(
        'div',
        'steps',
        step(1, 'Add parts', phone.matches ? 'Open Parts at the bottom and tap a component.' : 'Drag components from the left onto the board.'),
        step(2, 'Wire them', phone.matches ? 'Tap a pin, then another pin. Pinch to zoom in.' : 'Click a pin, then another pin, to connect a jumper wire.'),
        step(3, 'Run', phone.matches ? 'Write your sketch under Code and press ▶.' : 'Write your sketch and press Start Simulation.'),
      ),
      h('div', 'modal-actions', later, go),
    ),
    { className: 'small', onClose: () => localStorage.setItem(WELCOME_KEY, '1') },
  );
  go.onclick = () => {
    m.close();
    openGallery();
  };
  later.onclick = () => m.close();
}

// ======================================================================= Account

// The learner's account menu at the right of the toolbar, and the logo going back to My lessons
// (to the home page for people without the lessons).
// Not in teaching mode (it is recorded for videos), and not for anyone without a learner note on
// this device, such as a teacher on teach.makershop.in.
function setUpAccount() {
  const who = !teaching && me();
  if (!who) return;
  const lesson = lessonId && LESSONS[lessonId];
  const logOut = async () => {
    const ok = await confirmBox('Your circuit stays saved in this browser. Download it with Save first if you want your own copy.', {
      title: 'Log out?',
      ok: 'Log out',
      danger: true,
    });
    if (ok) location.href = '/learn.html#/logout';
  };
  const menu = accountMenu(who, {
    logOut,
    first: lesson ? [[`Back to Lesson ${lesson.number}`, `/learn.html#/${lessonId}`]] : [],
    more: [['Home', '/']],
  });
  // Keys typed in the menu stay there: R would rotate a part, Delete would remove one.
  menu.addEventListener('keydown', (e) => e.stopPropagation());
  $('account').replaceChildren(menu);

  const logo = document.querySelector('.topbar .logo');
  const [to, title] = simulatorOnly() ? ['/', 'Home'] : ['/learn.html#/', 'My lessons'];
  const home = Object.assign(document.createElement('a'), { className: 'logo', href: to, title });
  home.setAttribute('aria-label', title);
  home.append(...logo.childNodes);
  logo.replaceWith(home);
}
setUpAccount();

// ======================================================================= Keyboard

window.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'Enter') {
    e.preventDefault();
    engine ? restart() : start();
  } else if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveFile();
  } else if (e.key === '?' && !e.target.closest('input, textarea, select, .cm-editor')) {
    openHelp();
  }
});


// ======================================================================= Phone layout

function setView(v) {
  if (v === 'parts') {
    const open = !document.body.classList.contains('drawer-open');
    document.body.classList.toggle('drawer-open', open);
    for (const b of $('mtabs').querySelectorAll('button')) b.classList.toggle('active', open ? b.dataset.view === 'parts' : b.dataset.view === view);
    if (open) closeMoreMenu();
    return;
  }
  document.body.classList.remove('drawer-open');
  view = v;
  document.body.classList.remove('view-circuit', 'view-code', 'view-serial', 'view-lesson');
  document.body.classList.add(`view-${v}`);
  for (const b of $('mtabs').querySelectorAll('button')) b.classList.toggle('active', b.dataset.view === v);
  if (v === 'serial') {
    $('serialDot').hidden = true;
    if ($('autoscroll').checked) serialOut.scrollTop = serialOut.scrollHeight;
  }
  if (v === 'circuit') closeMoreMenu();
}

$('mtabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (b) setView(b.dataset.view);
});
$('drawerScrim').addEventListener('click', () => setView(view));

// Errors listed in the problems box jump to the code view on phones.
$('problems').addEventListener('click', () => phone.matches && setView('code'), true);

const moreMenu = $('moreMenu');
function closeMoreMenu() {
  moreMenu.hidden = true;
  $('moreBtn').setAttribute('aria-expanded', 'false');
}
function openMoreMenu() {
  moreMenu.innerHTML = '';
  const name = h('input');
  name.value = projectName.value;
  name.maxLength = 60;
  name.setAttribute('aria-label', 'Project name');
  name.addEventListener('input', () => {
    projectName.value = name.value;
    projectName.dispatchEvent(new Event('input'));
  });
  moreMenu.append(h('div', 'name-row', name));
  const item = (iconName, label, target) => {
    const b = h('button');
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `${icon(iconName)}<span>${label}</span>`;
    b.onclick = () => {
      closeMoreMenu();
      $(target).click();
    };
    moreMenu.append(b);
  };
  item('examples', 'Examples', 'examplesBtn');
  item('file', 'New project', 'newProject');
  item('open', 'Open file', 'openProject');
  item('download', 'Save file', 'saveProject');
  item('share', 'Share link', 'shareProject');
  moreMenu.append(h('hr'));
  item(soundOn ? 'soundOn' : 'soundOff', `Buzzer sound: ${soundOn ? 'on' : 'off'}`, 'sound');
  item('help', 'Help', 'helpBtn');
  moreMenu.hidden = false;
  $('moreBtn').setAttribute('aria-expanded', 'true');
}
$('moreBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  moreMenu.hidden ? openMoreMenu() : closeMoreMenu();
});
document.addEventListener('pointerdown', (e) => {
  if (!moreMenu.hidden && !e.target.closest?.('#moreMenu, #moreBtn')) closeMoreMenu();
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeMoreMenu();
  document.body.classList.remove('drawer-open');
});

// Leaving phone size puts everything back side by side.
phone.addEventListener('change', () => {
  setView('circuit');
  renderInspector(editor.selection);
  requestAnimationFrame(() => editor.fit());
});
setView('circuit');

// ======================================================================= Boot

buildPalette();

async function boot() {
  const hash = location.hash;
  if (hash.startsWith('#p=')) {
    try {
      const p = await decodeProject(hash.slice(3));
      history.replaceState(null, '', location.pathname + (location.search || '?practice'));
      await loadProject(p);
      toast(`Opened shared project “${projectName.value}”`, 'ok', 3500);
      localStorage.setItem(WELCOME_KEY, '1');
      return;
    } catch {
      toast('That share link is damaged or incomplete', 'error', 4000);
    }
  }
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {}
  if (lessonId) {
    await startLesson({ editor, code, stop, loadProject, isRunning: () => !!engine, savedProject: () => saved });
    if (phone.matches) setView('lesson');
    return;
  }
  if (saved?.parts?.length) await loadProject(saved);
  else await loadProject(PROJECTS[DEFAULT_PROJECT](), DEFAULT_PROJECT);
  const welcome = () => {
    if (!localStorage.getItem(WELCOME_KEY)) showWelcome();
  };
  // Opening the app asks a teacher for learning or teaching; learners go straight in. "?practice" (added once the simulator is
  // chosen, so a reload doesn't ask again) goes straight in, and so do phones: teaching needs a computer.
  if (!isTeacher || phone.matches || new URLSearchParams(location.search).has('practice') || localStorage.getItem(SKIP_START_KEY)) return welcome();
  chooseMode({
    onPractice: () => {
      history.replaceState(null, '', `${location.pathname}?practice`);
      setTimeout(welcome, 200); // after the chooser has closed
    },
  });
}
if (!leaving) boot();

window.sim = { editor, code, get engine() { return engine; }, start, stop, loadProject }; // for debugging and scripted screenshots
