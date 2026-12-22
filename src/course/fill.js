// "Show me": works out what a lesson step still needs and adds only that, around whatever has been
// built by hand. Hand-placed parts have their own ids, so they are recognised by type and by where
// they are plugged in, not by id.
import { CATALOG } from '../parts/catalog.js';
import { newId } from '../editor/editor.js';

const key = (part, pin) => `${part}:${pin}`;
const isBase = (p) => p.type === 'uno' || p.type === 'breadboard';
// Either way round is the same part.
const REVERSIBLE = new Set(['resistor']);

const groupsOf = new Map(); // type -> Map(pin -> name shared by the pins joined inside the part)
function joined(type, pin) {
  if (!groupsOf.has(type)) {
    const names = new Map();
    for (const group of CATALOG[type].internal?.({}) ?? []) {
      const name = group.map((p) => names.get(p)).find(Boolean) ?? group[0];
      for (const p of group) names.set(p, name);
    }
    groupsOf.set(type, names);
  }
  return groupsOf.get(type).get(pin) ?? pin;
}

/** The finished circuit as the editor lays it out: call while it is loaded. */
export const snapshot = (editor) => ({ ...editor.toJSON(), plugged: new Map(editor.netlist.plugged) });

/** What is on the canvas now. A breadboard that was turned holds nothing the way the lesson means it. */
function read(editor, goal) {
  const now = editor.toJSON();
  const board = now.parts.find((p) => p.type === 'breadboard');
  const turned = board && board.rot !== (goal.parts.find((p) => p.type === 'breadboard')?.rot ?? 0);
  return { ...now, plugged: turned ? new Map() : new Map(editor.netlist.plugged) };
}

/** The breadboard strips a part's pins sit in: { pin: strip }. */
function seat(circuit, part) {
  const pins = {};
  for (const [pinK, holeK] of circuit.plugged) {
    if (pinK.startsWith(`${part.id}:`)) pins[pinK.slice(part.id.length + 1)] = joined('breadboard', holeK.slice(holeK.indexOf(':') + 1));
  }
  return pins;
}

function sameSeat(type, a, b) {
  const flat = (s) => (REVERSIBLE.has(type) ? Object.values(s).sort().join() : Object.keys(s).sort().map((k) => `${k}=${s[k]}`).join());
  return flat(a) === flat(b);
}

/** Pairs each part of the finished circuit with the one standing in for it: Map(goal id -> part on the canvas). */
function pair(now, goal) {
  const found = new Map();
  const free = new Set(now.parts);
  const take = (g, p) => {
    found.set(g.id, p);
    free.delete(p);
  };
  const byId = (g) => (a, b) => (b.id === g.id) - (a.id === g.id);
  for (const g of goal.parts) {
    const place = isBase(g) ? null : seat(goal, g);
    const p = [...free].filter((x) => x.type === g.type && (!place || sameSeat(g.type, place, seat(now, x)))).sort(byId(g))[0];
    if (p) take(g, p);
  }
  return { found, free };
}

/** Points the step's hints at the parts on the canvas, which may have other ids or have been moved. */
export function followGuide(guide, editor, goal) {
  if (!guide) return null;
  const { found } = pair(read(editor, goal), goal);
  const to = (r) => ({ ...r, part: found.get(r.part)?.id ?? r.part });
  const moved = goal.parts.some((g) => isBase(g) && found.has(g.id) && (found.get(g.id).x !== g.x || found.get(g.id).y !== g.y));
  return {
    spots: guide.spots.map(to),
    // Bends are drawn for the lesson's own layout, so a moved board gets straight lines.
    paths: guide.paths.map((path) => path.filter((p) => !moved || !Array.isArray(p)).map((p) => (Array.isArray(p) ? p : to(p)))),
  };
}

/**
 * The canvas with everything in `want` present.
 * A stray part or wire that was clearly meant for a missing place is moved there, so nothing doubles up;
 * the rest is left exactly as it was built.
 * @param want  { parts, wires } ids of the lesson's circuit up to this step
 * @param look  { id: { color, value... } } settings to put right on this step's own parts
 * @returns { project, changed }  changed: how many things were added, moved or put right
 */
export function fillIn(editor, goal, want, look = {}) {
  const now = read(editor, goal);
  const { found, free } = pair(now, goal);
  const goalPart = new Map(goal.parts.map((p) => [p.id, p]));
  const parts = now.parts;
  const ids = new Set([...parts, ...now.wires].map((x) => x.id));
  const fresh = (id, prefix) => {
    const use = ids.has(id) ? newId(prefix) : id;
    ids.add(use);
    return use;
  };
  let changed = 0;

  // Boards first: the places on them follow from where they are.
  const settled = new Set(); // goal ids now standing exactly where the lesson has them
  const goalBoard = goal.parts.find((p) => p.type === 'breadboard');
  const offset = { x: 0, y: 0 };
  for (const g of goal.parts.filter(isBase)) {
    const p = found.get(g.id);
    if (!p) {
      const add = { ...g, id: fresh(g.id, g.type), props: { ...g.props } };
      parts.push(add);
      found.set(g.id, add);
      changed++;
    } else if (g === goalBoard) {
      if (p.rot !== g.rot) {
        p.rot = g.rot;
        changed++;
      }
      offset.x = p.x - g.x;
      offset.y = p.y - g.y;
    }
  }

  for (const id of want.parts) {
    const g = goalPart.get(id);
    if (isBase(g)) continue;
    const on = Object.keys(seat(goal, g)).length ? offset : { x: 0, y: 0 };
    if (!found.has(id)) {
      const spot = { x: g.x + on.x, y: g.y + on.y, rot: g.rot };
      const stray = [...free].filter((p) => p.type === g.type).sort((a, b) => (b.id === id) - (a.id === id))[0];
      const p = stray ?? { ...g, id: fresh(id, g.type), props: { ...g.props } };
      Object.assign(p, spot);
      if (stray) free.delete(stray);
      else parts.push(p);
      found.set(id, p);
      settled.add(id);
      changed++;
    }
    for (const [k, v] of Object.entries(look[id] ?? {})) {
      const p = found.get(id);
      if (p.props[k] === v) continue;
      p.props[k] = v;
      changed++;
    }
  }

  // Wires are compared by what they join: any hole of a strip, any GND pin, either way round.
  const goalId = new Map([...found].map(([g, p]) => [p.id, g]));
  const goalEnd = ({ part, pin }) => {
    const hole = goal.plugged.get(key(part, pin));
    if (hole) return `strip:${joined('breadboard', hole.slice(hole.indexOf(':') + 1))}`;
    const { type } = goalPart.get(part);
    return `${type === 'breadboard' ? 'strip' : part}:${joined(type, pin)}`;
  };
  const nowEnd = ({ part, pin }) => {
    const g = goalId.get(part);
    if (g && settled.has(g)) return goalEnd({ part: g, pin });
    const hole = now.plugged.get(key(part, pin));
    if (hole) return `strip:${joined('breadboard', hole.slice(hole.indexOf(':') + 1))}`;
    return g ? goalEnd({ part: g, pin }) : `own-${part}:${pin}`;
  };
  const uno = goal.parts.find((p) => p.type === 'uno')?.id;
  const power = (end) => /^(5V|3\.3V|3V3|VIN|GND)/.test(end.startsWith(`${uno}:`) ? end.slice(uno.length + 1) : '');
  const signal = (end) => !power(end) && !/^strip:[tb][pn]\d+$/.test(end);
  const ends = (w, of) => [of(w.from), of(w.to)].sort();

  const loose = new Set(now.wires);
  const missing = [];
  for (const g of goal.wires) {
    const e = ends(g, goalEnd);
    const w = [...loose].find((x) => ends(x, nowEnd).join('|') === e.join('|'));
    if (w) loose.delete(w);
    else if (want.wires.has(g.id)) missing.push([g, e]);
  }

  const shift = (id) => {
    const g = goalPart.get(id);
    if (!isBase(g) && Object.keys(seat(goal, g)).length) return offset;
    const p = found.get(id);
    return { x: p.x - g.x, y: p.y - g.y };
  };
  for (const [g, e] of missing) {
    const a = shift(g.from.part);
    const b = shift(g.to.part);
    const end = (r) => ({ part: found.get(r.part).id, pin: r.pin });
    const path = { from: end(g.from), to: end(g.to), points: g.points.map(([x, y]) => [x + a.x, y + a.y]) };
    // The ends moved apart: the lesson's bends no longer fit, so let the editor route it.
    if (a.x !== b.x || a.y !== b.y) path.route = true;
    // One end right and the other wrong: move that wire. The same for the wrong power pin, or
    // adding the right one beside it would short 5V to GND.
    const stray = [...loose].find((w) => {
      const s = ends(w, nowEnd);
      const same = s.find((x) => e.includes(x));
      if (!same) return false;
      const other = (list) => list[1 - list.indexOf(same)];
      return signal(same) || (power(other(s)) && power(other(e)));
    });
    if (stray) {
      loose.delete(stray);
      Object.assign(stray, path);
    } else now.wires.push({ ...path, id: fresh(g.id, 'w'), color: g.color });
    changed++;
  }

  return { project: { parts, wires: now.wires }, changed };
}
