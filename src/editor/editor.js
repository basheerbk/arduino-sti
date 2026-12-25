// Drag-and-drop circuit editor: parts, jumper wires, breadboard snapping, pan/zoom, undo.
import { BOARDS, boardPart } from '../boards.js';
import { CATALOG, createPartElement } from '../parts/catalog.js';
import { PITCH } from '../parts/custom.js';
import { buildNetlist } from '../circuit/netlist.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const WIRE_COLORS = ['#e53935', '#212121', '#1e88e5', '#43a047', '#fdd835', '#fb8c00', '#8e24aa', '#ffffff'];

let uid = 0;
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(uid++).toString(36)}`;
const snap = (v, g = PITCH) => Math.round(v / g) * g;

// ---------- checking a project that comes from outside (share link, file, saved copy, lesson)

// Part ids are joined to pin names with ':', and wire ids go into a quoted CSS selector, so no ':', quotes or brackets.
const ID = /^[\w.+-]{1,64}$/;
const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const MAX_PARTS = 300;
const MAX_WIRES = 1000;
const MAX_POINTS = 200;
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const choice = (o) => (Array.isArray(o) ? o[0] : o); // select options are values or [value, label]

/** A part setting as its control allows (a number in range, one of the choices, a tick), else undefined. */
function cleanProp(ctl, v) {
  if (ctl.type === 'range') return typeof v === 'number' && Number.isFinite(v) ? Math.min(ctl.max, Math.max(ctl.min, v)) : undefined;
  if (ctl.type === 'checkbox') return typeof v === 'boolean' ? v : undefined;
  if (ctl.type === 'select') return ctl.options.map(choice).find((o) => String(o) === String(v));
  return undefined;
}

/**
 * The project with only what the editor can show safely: known part types, settings their controls
 * allow, wires between parts that exist, hex colours and numeric bend points. Values such as a wire's
 * colour or a sensor reading end up in SVG markup, so nothing else gets through.
 */
export function cleanProject(project) {
  const parts = [];
  const ids = new Set();
  for (const p of (Array.isArray(project?.parts) ? project.parts : []).slice(0, MAX_PARTS)) {
    const def = p && typeof p.type === 'string' && Object.hasOwn(CATALOG, p.type) ? CATALOG[p.type] : null;
    if (!def || typeof p.id !== 'string' || !ID.test(p.id) || ids.has(p.id)) continue;
    ids.add(p.id);
    const props = {};
    const given = p.props && typeof p.props === 'object' ? p.props : {};
    for (const ctl of [...(def.props ?? []), ...(def.live ?? [])]) {
      const v = Object.hasOwn(given, ctl.key) ? cleanProp(ctl, given[ctl.key]) : undefined;
      if (v !== undefined) props[ctl.key] = v;
    }
    parts.push({ id: p.id, type: p.type, x: num(p.x), y: num(p.y), rot: ((Math.round(num(p.rot) / 90) * 90) % 360 + 360) % 360, props });
  }

  const end = (e) => e && typeof e.part === 'string' && ids.has(e.part) && typeof e.pin === 'string' && e.pin.length <= 24;
  const wires = [];
  const wireIds = new Set();
  for (const w of (Array.isArray(project?.wires) ? project.wires : []).slice(0, MAX_WIRES)) {
    if (!w || !end(w.from) || !end(w.to)) continue;
    const id = typeof w.id === 'string' && ID.test(w.id) && !wireIds.has(w.id) ? w.id : newId('w');
    wireIds.add(id);
    const points = (Array.isArray(w.points) ? w.points : [])
      .filter((pt) => Array.isArray(pt) && pt.length === 2 && pt.every((c) => typeof c === 'number' && Number.isFinite(c)))
      .slice(0, MAX_POINTS)
      .map(([x, y]) => [x, y]);
    const wire = { id, from: { part: w.from.part, pin: w.from.pin }, to: { part: w.to.part, pin: w.to.pin }, color: typeof w.color === 'string' && HEX.test(w.color) ? w.color : WIRE_COLORS[0], points };
    if (w.route === 'hv' || w.route === 'vh' || w.route === true || (typeof w.route === 'number' && Number.isFinite(w.route))) wire.route = w.route;
    wires.push(wire);
  }
  return { parts, wires };
}

export class Editor {
  constructor(canvas, { onChange, onSelect, onInteract, onHover } = {}) {
    this.canvas = canvas;
    Object.assign(this, { onChange, onSelect, onInteract, onHover });
    this.project = { parts: [], wires: [] };
    this.view = { x: 40, y: 40, zoom: 1 };
    this.elements = new Map(); // part id -> part element
    this.wrappers = new Map(); // part id -> wrapper div
    this.runtime = new Map(); // part id -> transient state (pressed, ...)
    this.selection = null; // { kind: 'part' | 'wire', id }
    this.locked = false; // true while simulating
    this.wireColor = WIRE_COLORS[0];
    this.history = [];
    this.future = [];

    canvas.innerHTML = `
      <div class="world">
        <div class="parts-layer"></div>
        <svg class="wire-layer" xmlns="${SVG_NS}"><g class="wires"></g><polyline class="temp-wire" points=""/><g class="guide"></g></svg>
      </div>`;
    this.world = canvas.querySelector('.world');
    this.partsLayer = canvas.querySelector('.parts-layer');
    this.wireLayer = canvas.querySelector('.wires');
    this.tempWire = canvas.querySelector('.temp-wire');
    this.guideLayer = canvas.querySelector('.guide');
    this.guide = null; // lesson hints, see setGuide()

    this.bindEvents();
    this.applyView();
  }

  // ---------------------------------------------------------------- Project

  load(project, { keepHistory = false } = {}) {
    project = cleanProject(project);
    this.cancelWire();
    this.partsLayer.innerHTML = '';
    this.elements.clear();
    this.wrappers.clear();
    this.runtime.clear();
    this.selection = null;
    this.project = { parts: [], wires: [] };
    for (const p of project.parts) this.mountPart({ ...p, props: { ...CATALOG[p.type].defaults, ...p.props } });
    this.project.wires = project.wires.map((w) => ({ ...w, points: w.points ?? [] }));
    if (!keepHistory) {
      this.history = [];
      this.future = [];
    }
    this.lastSaved = this.toJSON();
    this.onSelect?.(null);
    return this.whenReady().then(() => {
      this.autoRoute();
      this.lastSaved = this.toJSON();
      this.refresh();
    });
  }

  /** Wires saved with `route` get tidy vertical–horizontal–vertical bends once pin positions are known. */
  autoRoute() {
    for (const w of this.project.wires) {
      if (!w.route) continue;
      const a = this.pinPos(w.from.part, w.from.pin);
      const b = this.pinPos(w.to.part, w.to.pin);
      if (a && b) {
        if (w.route === 'hv') w.points = [[b.x, a.y]];
        else if (w.route === 'vh') w.points = [[a.x, b.y]];
        else {
          const y = typeof w.route === 'number' ? w.route : (a.y + b.y) / 2;
          w.points = [[a.x, y], [b.x, y]];
        }
      }
      delete w.route;
    }
  }

  toJSON() {
    return {
      parts: this.project.parts.map(({ id, type, x, y, rot, props }) => ({ id, type, x, y, rot, props: { ...props } })),
      wires: this.project.wires.map(({ id, from, to, color, points }) => ({ id, from, to, color, points })),
    };
  }

  /** Wait until every part has rendered (so sizes and pin positions are known). */
  whenReady() {
    return Promise.all([...this.elements.values()].map((el) => el.updateComplete ?? Promise.resolve()));
  }

  commit() {
    this.history.push(JSON.stringify(this.lastSaved ?? { parts: [], wires: [] }));
    if (this.history.length > 100) this.history.shift();
    this.future = [];
    this.lastSaved = this.toJSON();
    this.refresh();
    this.onChange?.();
  }

  /** Swaps in a changed circuit as one step that undo takes back. The view stays where it is. */
  async change(project) {
    this.cancelDrag?.();
    this.history.push(JSON.stringify(this.toJSON()));
    if (this.history.length > 100) this.history.shift();
    this.future = [];
    await this.load(project, { keepHistory: true });
    this.onChange?.();
  }

  undo() {
    if (this.locked || !this.history.length) return;
    this.future.push(JSON.stringify(this.toJSON()));
    const prev = JSON.parse(this.history.pop());
    this.load(prev, { keepHistory: true });
    this.lastSaved = prev;
    this.onChange?.();
  }

  redo() {
    if (this.locked || !this.future.length) return;
    this.history.push(JSON.stringify(this.toJSON()));
    const next = JSON.parse(this.future.pop());
    this.load(next, { keepHistory: true });
    this.lastSaved = next;
    this.onChange?.();
  }

  markSaved() {
    this.lastSaved = this.toJSON();
  }

  // ---------------------------------------------------------------- Parts

  mountPart(part) {
    const def = CATALOG[part.type];
    part.rot ??= 0;
    const wrap = document.createElement('div');
    wrap.className = 'part';
    wrap.dataset.id = part.id;
    const el = createPartElement(part.type, part.props);
    wrap.append(el);
    this.partsLayer.append(wrap);
    this.project.parts.push(part);
    this.elements.set(part.id, el);
    this.wrappers.set(part.id, wrap);
    this.runtime.set(part.id, {});
    this.placeWrapper(part);

    // Interactions that work while simulating
    el.addEventListener('button-press', () => this.interact(part, 'pressed', true));
    el.addEventListener('button-release', () => this.interact(part, 'pressed', false));
    if (part.type === 'pot') {
      el.addEventListener('input', () => {
        part.props.value = Math.round(el.value);
        this.interact(part, 'value', part.props.value, true);
      });
    }
    if (def.clickToggles) {
      el.addEventListener('click', () => {
        if (this.dragMoved) return;
        const k = def.clickToggles;
        part.props[k] = !part.props[k];
        el.setState?.({ [k]: part.props[k] });
        this.interact(part, k, part.props[k], true);
      });
    }
    def.mount?.(el, (key, value) => !this.dragMoved && this.interact(part, key, value));
    (el.updateComplete ?? Promise.resolve()).then(() => this.buildPinHotspots(part));
    return part;
  }

  /** A part is used: its state changes, or one of its settings (isProp). key can hold several: { x, y }. */
  interact(part, key, value, isProp = false) {
    if (!isProp) Object.assign(this.runtime.get(part.id), typeof key === 'object' ? key : { [key]: value });
    this.onInteract?.(part, key, value, isProp);
  }

  addPart(type, x, y, props = {}) {
    const def = CATALOG[type];
    if (def.single) {
      const existing = this.project.parts.find((p) => p.type === type);
      if (existing) {
        this.select({ kind: 'part', id: existing.id });
        return existing;
      }
    }
    if (type in BOARDS && boardPart(this.project)) {
      // a project has one board
      this.select({ kind: 'part', id: boardPart(this.project).id });
      return boardPart(this.project);
    }
    const part = this.mountPart({ id: type in BOARDS ? type : newId(type), type, x, y, rot: 0, props: { ...def.defaults, ...props } });
    const el = this.elements.get(part.id);
    (el.updateComplete ?? Promise.resolve()).then(() => {
      // center on the drop point, then snap the first pin to the grid
      const w = this.wrappers.get(part.id);
      part.x = x - w.offsetWidth / 2;
      part.y = y - w.offsetHeight / 2;
      this.snapPart(part);
      this.placeWrapper(part);
      this.select({ kind: 'part', id: part.id });
      this.commit();
    });
    return part;
  }

  removePart(id) {
    if (this.part(id)?.type in BOARDS) return;
    this.project.parts = this.project.parts.filter((p) => p.id !== id);
    this.project.wires = this.project.wires.filter((w) => w.from.part !== id && w.to.part !== id);
    this.wrappers.get(id)?.remove();
    this.elements.delete(id);
    this.wrappers.delete(id);
    this.runtime.delete(id);
    if (this.selection?.id === id) this.select(null);
    this.commit();
  }

  removeWire(id) {
    this.project.wires = this.project.wires.filter((w) => w.id !== id);
    if (this.selection?.id === id) this.select(null);
    this.commit();
  }

  rotatePart(id) {
    const part = this.part(id);
    if (!part) return;
    part.rot = ((part.rot ?? 0) + 90) % 360;
    this.snapPart(part);
    this.placeWrapper(part);
    this.commit();
  }

  setProp(id, key, value) {
    const part = this.part(id);
    const pins = JSON.stringify(this.pins(part));
    part.props[key] = value;
    const el = this.elements.get(id);
    CATALOG[part.type].apply?.(el, part.props);
    el.setState?.({ [key]: value });
    if (JSON.stringify(this.pins(part)) !== pins) { // a strip with more LEDs has its pins somewhere else
      this.snapPart(part);
      this.placeWrapper(part);
      this.buildPinHotspots(part);
    }
    if (!this.locked) this.commit();
  }

  part(id) {
    return this.project.parts.find((p) => p.id === id);
  }

  placeWrapper(part) {
    const w = this.wrappers.get(part.id);
    w.style.left = `${part.x}px`;
    w.style.top = `${part.y}px`;
    w.style.transform = part.rot ? `rotate(${part.rot}deg)` : '';
  }

  snapPart(part) {
    const pins = this.pins(part);
    if (!pins.length) {
      part.x = snap(part.x);
      part.y = snap(part.y);
      return;
    }
    const p0 = pins[0];
    part.x += snap(p0.x) - p0.x;
    part.y += snap(p0.y) - p0.y;
  }

  /**
   * What travels with a dragged part: for a breadboard, every part plugged into its holes,
   * plus the bends of wires that run only between those parts.
   */
  dragGroup(part) {
    const riders = [];
    if (part.type === 'breadboard' && this.netlist) {
      const ids = new Set();
      for (const [pinK, holeK] of this.netlist.plugged) {
        if (holeK.startsWith(`${part.id}:`)) ids.add(pinK.slice(0, pinK.indexOf(':')));
      }
      ids.delete(part.id);
      for (const id of ids) {
        const r = this.part(id);
        if (r) riders.push({ part: r, ox: r.x, oy: r.y });
      }
    }
    const inGroup = new Set([part.id, ...riders.map((r) => r.part.id)]);
    const bends = this.project.wires
      .filter((w) => w.points.length && inGroup.has(w.from.part) && inGroup.has(w.to.part))
      .map((w) => ({ wire: w, points: w.points.map(([x, y]) => [x, y]) }));
    return { riders, bends };
  }

  /** Places a dragged part and shifts its riders and wire bends by the same amount. */
  moveGroup(drag) {
    const dx = drag.part.x - drag.ox;
    const dy = drag.part.y - drag.oy;
    this.placeWrapper(drag.part);
    for (const r of drag.riders ?? []) {
      r.part.x = r.ox + dx;
      r.part.y = r.oy + dy;
      this.placeWrapper(r.part);
    }
    for (const b of drag.bends ?? []) b.wire.points = b.points.map(([x, y]) => [x + dx, y + dy]);
    this.redrawWires();
  }

  /** Pins of a part in world coordinates. */
  pins(part) {
    const el = this.elements.get(part.id);
    const wrap = this.wrappers.get(part.id);
    const info = el?.pinInfo ?? [];
    const cx = wrap.offsetWidth / 2;
    const cy = wrap.offsetHeight / 2;
    const a = ((part.rot ?? 0) * Math.PI) / 180;
    const cos = Math.round(Math.cos(a));
    const sin = Math.round(Math.sin(a));
    return info.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      return { name: p.name, x: part.x + cx + dx * cos - dy * sin, y: part.y + cy + dx * sin + dy * cos };
    });
  }

  pinPos(partId, pinName) {
    const part = this.part(partId);
    return part && this.pins(part).find((p) => p.name === pinName);
  }

  buildPinHotspots(part) {
    const wrap = this.wrappers.get(part.id);
    if (!wrap) return;
    wrap.querySelector('svg.pins')?.remove();
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'pins');
    const size = part.type === 'breadboard' ? 6 : 7;
    for (const p of this.elements.get(part.id).pinInfo ?? []) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', p.x - size / 2);
      r.setAttribute('y', p.y - size / 2);
      r.setAttribute('width', size);
      r.setAttribute('height', size);
      r.setAttribute('rx', 1.5);
      r.setAttribute('class', 'pin-hit');
      r.dataset.part = part.id;
      r.dataset.pin = p.name;
      svg.append(r);
    }
    wrap.append(svg);
  }

  // ---------------------------------------------------------------- Wires & connectivity view

  refresh() {
    this.redrawWires();
    this.netlist = buildNetlist(this.project, { pins: (p) => this.pins(p) });
    // Highlight part pins that are plugged into the breadboard, and holes in use
    const used = new Set();
    for (const [pinK, holeK] of this.netlist.plugged) {
      used.add(pinK);
      used.add(holeK);
    }
    for (const w of this.project.wires) {
      used.add(`${w.from.part}:${w.from.pin}`);
      used.add(`${w.to.part}:${w.to.pin}`);
    }
    for (const r of this.canvas.querySelectorAll('.pin-hit')) {
      r.classList.toggle('used', used.has(`${r.dataset.part}:${r.dataset.pin}`));
    }
    this.drawGuide();
  }

  /**
   * Points at places on the canvas: { spots: [{part, pin, label, side}], paths: [[{part, pin} | [x, y], ...]] }.
   * A spot turns green once something is connected to it. null clears.
   */
  setGuide(guide) {
    this.guide = guide;
    this.drawGuide();
  }

  drawGuide() {
    const at = (p) => (Array.isArray(p) ? p : [this.pinPos(p.part, p.pin)].filter(Boolean).map((q) => [q.x, q.y])[0]);
    const used = new Set();
    for (const w of this.project.wires) used.add(`${w.from.part}:${w.from.pin}`).add(`${w.to.part}:${w.to.pin}`);
    for (const [, holeKey] of this.netlist?.plugged ?? []) used.add(holeKey);

    const nodes = [];
    const add = (tag, attrs, text) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (text) el.textContent = text;
      nodes.push(el);
    };
    const done = (this.guide?.spots ?? []).every((s) => used.has(`${s.part}:${s.pin}`));
    if (!done) {
      for (const path of this.guide?.paths ?? []) {
        const pts = path.map(at);
        if (pts.every(Boolean)) add('polyline', { class: 'guide-path', points: pts.map((p) => p.join(',')).join(' ') });
      }
    }
    for (const s of this.guide?.spots ?? []) {
      const p = at(s);
      if (!p) continue;
      const [x, y] = p;
      const ok = used.has(`${s.part}:${s.pin}`) ? ' ok' : '';
      add('circle', { class: `guide-pulse${ok}`, cx: x, cy: y, r: 6 });
      add('circle', { class: `guide-ring${ok}`, cx: x, cy: y, r: 4.5 });
      const [dx, dy, anchor] = { left: [-9, 3, 'end'], right: [9, 3, 'start'], above: [0, -10, 'middle'], below: [0, 16, 'middle'] }[s.side ?? 'above'];
      add('text', { class: `guide-label${ok}`, x: x + dx, y: y + dy, 'text-anchor': anchor }, s.label);
    }
    this.guideLayer.replaceChildren(...nodes);
  }

  /** Highlights every pin and wire electrically connected to partId:pin (null clears). */
  highlightNet(partId, pin) {
    for (const el of this.canvas.querySelectorAll('.net-hl')) el.classList.remove('net-hl');
    if (!partId || !this.netlist) return;
    const net = this.netlist.netOf.get(`${partId}:${pin}`);
    if (net === undefined) return;
    const members = this.netlist.members?.[net] ?? null;
    const inNet = (k) => this.netlist.netOf.get(k) === net;
    let count = 0;
    for (const r of this.canvas.querySelectorAll('.pin-hit')) {
      if (inNet(`${r.dataset.part}:${r.dataset.pin}`)) {
        r.classList.add('net-hl');
        count++;
      }
    }
    for (const w of this.project.wires) {
      if (inNet(`${w.from.part}:${w.from.pin}`)) this.canvas.querySelector(`.wire[data-wire="${w.id}"]`)?.classList.add('net-hl');
    }
    return members ?? count;
  }

  wirePoints(w) {
    const a = this.pinPos(w.from.part, w.from.pin);
    const b = this.pinPos(w.to.part, w.to.pin);
    if (!a || !b) return null;
    return [[a.x, a.y], ...w.points, [b.x, b.y]];
  }

  redrawWires() {
    const frag = document.createDocumentFragment();
    for (const w of this.project.wires) {
      const pts = this.wirePoints(w);
      if (!pts) continue;
      const str = pts.map((p) => p.join(',')).join(' ');
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', `wire${this.selection?.id === w.id ? ' selected' : ''}`);
      g.dataset.wire = w.id;
      // Built with setAttribute, never markup: the colour and points come from the project.
      const add = (tag, attrs) => {
        const el = document.createElementNS(SVG_NS, tag);
        for (const k in attrs) el.setAttribute(k, attrs[k]);
        g.append(el);
      };
      add('polyline', { class: 'wire-hit', points: str });
      add('polyline', { class: 'wire-shadow', points: str });
      add('polyline', { class: 'wire-line', points: str, stroke: w.color });
      add('circle', { cx: pts[0][0], cy: pts[0][1], r: 2.2, fill: w.color });
      add('circle', { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 2.2, fill: w.color });
      frag.append(g);
    }
    this.wireLayer.replaceChildren(frag);
    this.drawGuide();
  }

  startWire(partId, pin) {
    this.drawing = { from: { part: partId, pin }, points: [] };
    this.canvas.classList.add('drawing');
  }

  finishWire(partId, pin) {
    const d = this.drawing;
    this.cancelWire();
    if (d.from.part === partId && d.from.pin === pin) return;
    const w = { id: newId('w'), from: d.from, to: { part: partId, pin }, color: this.wireColor, points: d.points };
    this.project.wires.push(w);
    this.select({ kind: 'wire', id: w.id });
    this.commit();
  }

  cancelWire() {
    this.drawing = null;
    this.tempWire.setAttribute('points', '');
    this.canvas.classList.remove('drawing');
  }

  updateTempWire(world) {
    const d = this.drawing;
    const a = this.pinPos(d.from.part, d.from.pin);
    const pts = [[a.x, a.y], ...d.points, [world.x, world.y]];
    this.tempWire.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
    this.tempWire.setAttribute('stroke', this.wireColor);
  }

  setWireColor(id, color) {
    const w = this.project.wires.find((x) => x.id === id);
    if (w) {
      w.color = color;
      this.commit();
    }
  }

  // ---------------------------------------------------------------- Selection

  select(sel) {
    this.selection = sel;
    for (const [id, w] of this.wrappers) w.classList.toggle('selected', sel?.kind === 'part' && sel.id === id);
    this.redrawWires();
    this.onSelect?.(sel);
  }

  setLocked(locked) {
    this.locked = locked;
    this.dragMoved = false; // or the first press on a part would still count as the end of a drag
    this.cancelWire();
    this.canvas.classList.toggle('locked', locked);
  }

  // ---------------------------------------------------------------- View

  applyView() {
    const { x, y, zoom } = this.view;
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    this.canvas.style.setProperty('--grid', `${PITCH * zoom}px`);
    this.canvas.style.backgroundPosition = `${x}px ${y}px`;
  }

  toWorld(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (clientX - r.left - this.view.x) / this.view.zoom, y: (clientY - r.top - this.view.y) / this.view.zoom };
  }

  viewCenter() {
    const r = this.canvas.getBoundingClientRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  zoomBy(factor, clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    clientX ??= r.left + r.width / 2;
    clientY ??= r.top + r.height / 2;
    const before = this.toWorld(clientX, clientY);
    this.view.zoom = Math.min(3, Math.max(0.25, this.view.zoom * factor));
    this.view.x = clientX - r.left - before.x * this.view.zoom;
    this.view.y = clientY - r.top - before.y * this.view.zoom;
    this.applyView();
  }

  /** The box around all parts and wires, in world coordinates. */
  bounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of this.project.parts) {
      const w = this.wrappers.get(p.id);
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + w.offsetWidth);
      maxY = Math.max(maxY, p.y + w.offsetHeight);
    }
    for (const w of this.project.wires) {
      for (const [x, y] of this.wirePoints(w) ?? []) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    return { minX, minY, maxX, maxY };
  }

  /** Fits `box` (default: everything) into the canvas, leaving `right` pixels of it free. */
  fit(box, right = 0) {
    if (!this.project.parts.length) return;
    const { minX, minY, maxX, maxY } = box ?? this.bounds();
    const full = this.canvas.getBoundingClientRect();
    const r = { width: full.width - right, height: full.height };
    const pad = 40;
    const zoom = Math.min(2, Math.max(0.25, Math.min((r.width - pad * 2) / (maxX - minX), (r.height - pad * 2) / (maxY - minY))));
    this.view = { zoom, x: (r.width - (maxX - minX) * zoom) / 2 - minX * zoom, y: (r.height - (maxY - minY) * zoom) / 2 - minY * zoom };
    this.applyView();
  }

  // ---------------------------------------------------------------- Events

  bindEvents() {
    const c = this.canvas;
    let drag = null;
    // Touch: two fingers pinch to zoom and pan together.
    const touches = new Map();
    let pinch = null;
    const pinchInfo = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };

    /** Lets go of whatever is being dragged and puts it back. */
    this.cancelDrag = () => {
      if (drag?.kind === 'part' && this.dragMoved) {
        drag.part.x = drag.ox;
        drag.part.y = drag.oy;
        this.moveGroup(drag);
        this.refresh();
      }
      drag = null;
      this.dragMoved = false;
    };

    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          // A second finger turns whatever the first one started into a pinch.
          if (drag?.kind === 'part' && this.dragMoved) {
            drag.part.x = drag.ox;
            drag.part.y = drag.oy;
            this.moveGroup(drag);
          }
          drag = null;
          this.dragMoved = false;
          pinch = { ...pinchInfo(), view: { ...this.view } };
          e.preventDefault();
          return;
        }
        if (touches.size > 2) return;
      }
      if (e.button === 2) {
        if (this.drawing) {
          e.preventDefault();
          this.cancelWire();
        }
        return;
      }
      const world = this.toWorld(e.clientX, e.clientY);
      const pinEl = e.target.closest?.('.pin-hit');
      const wireEl = e.target.closest?.('.wire');
      const partEl = e.target.closest?.('.part');
      this.dragMoved = false;

      if (pinEl && !this.locked) {
        e.preventDefault();
        if (this.drawing) this.finishWire(pinEl.dataset.part, pinEl.dataset.pin);
        else this.startWire(pinEl.dataset.part, pinEl.dataset.pin);
        return;
      }
      if (this.drawing) {
        this.drawing.points.push([snap(world.x, PITCH / 2), snap(world.y, PITCH / 2)]);
        this.updateTempWire(world);
        return;
      }
      if (wireEl) {
        this.select({ kind: 'wire', id: wireEl.dataset.wire });
        return;
      }
      if (partEl) {
        const id = partEl.dataset.id;
        // While running, a part that is used by hand isn't selected: its panel could cover it.
        if (this.locked && CATALOG[this.part(id).type].byHand) return;
        if (this.selection?.id !== id) this.select({ kind: 'part', id });
        if (this.locked) return; // let the part itself handle clicks (buttons, knobs)
        // Knob of the potentiometer: let it turn instead of dragging the part
        if (e.composedPath().some((n) => n.id === 'knob' || n.classList?.contains?.('cap'))) return;
        const part = this.part(id);
        drag = { kind: 'part', part, start: world, ox: part.x, oy: part.y, pointer: e.pointerId, ...this.dragGroup(part) };
        c.setPointerCapture(e.pointerId);
        return;
      }
      this.select(null);
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      c.setPointerCapture(e.pointerId);
    });

    c.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) {
        if (touches.size < 2) return;
        const now = pinchInfo();
        const r = c.getBoundingClientRect();
        const v = pinch.view;
        const zoom = Math.min(3, Math.max(0.25, v.zoom * (now.d / pinch.d)));
        // Keep the world point under the starting midpoint under the fingers' current midpoint.
        const wx = (pinch.mx - r.left - v.x) / v.zoom;
        const wy = (pinch.my - r.top - v.y) / v.zoom;
        this.view.zoom = zoom;
        this.view.x = now.mx - r.left - wx * zoom;
        this.view.y = now.my - r.top - wy * zoom;
        this.applyView();
        return;
      }
      const world = this.toWorld(e.clientX, e.clientY);
      if (this.drawing) this.updateTempWire(world);
      if (!drag) return;
      if (drag.kind === 'pan') {
        this.view.x = drag.vx + e.clientX - drag.sx;
        this.view.y = drag.vy + e.clientY - drag.sy;
        this.applyView();
      } else if (drag.kind === 'part') {
        const dx = world.x - drag.start.x;
        const dy = world.y - drag.start.y;
        if (!this.dragMoved && Math.hypot(dx, dy) < 3) return;
        this.dragMoved = true;
        const p = drag.part;
        p.x = drag.ox + dx;
        p.y = drag.oy + dy;
        this.snapPart(p);
        this.moveGroup(drag);
      }
    });

    const end = (e) => {
      touches.delete(e.pointerId);
      if (pinch) {
        if (!touches.size) pinch = null;
        return;
      }
      if (drag?.kind === 'part' && this.dragMoved) this.commit();
      drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });

    c.addEventListener('pointerover', (e) => {
      const pin = e.target.closest?.('.pin-hit');
      if (!pin) return;
      this.highlightNet(pin.dataset.part, pin.dataset.pin);
      this.onHover?.({ part: this.part(pin.dataset.part), pin: pin.dataset.pin, x: e.clientX, y: e.clientY });
    });
    c.addEventListener('pointerout', (e) => {
      if (!e.target.closest?.('.pin-hit')) return;
      this.highlightNet(null);
      this.onHover?.(null);
    });

    // Palette drag & drop
    c.addEventListener('dragover', (e) => e.preventDefault());
    c.addEventListener('drop', (e) => {
      e.preventDefault();
      const type = e.dataTransfer.getData('text/part-type');
      if (!type || this.locked || !Object.hasOwn(CATALOG, type)) return;
      const w = this.toWorld(e.clientX, e.clientY);
      this.addPart(type, w.x, w.y);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable], .cm-editor, .modal')) return;
      if (e.key === 'Escape') this.cancelWire();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? this.redo() : this.undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
      }
      if (this.locked || !this.selection) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (this.selection.kind === 'part') this.removePart(this.selection.id);
        else this.removeWire(this.selection.id);
      }
      if (e.key.toLowerCase() === 'r' && this.selection.kind === 'part') this.rotatePart(this.selection.id);
    });
  }
}
