// Turns parts + wires into electrical nets (groups of pins that are connected).
import { CATALOG } from '../parts/catalog.js';
import { BOARDS, boardPart } from '../boards.js';

const SNAP_DIST = 4; // px: a part pin this close to a breadboard hole is plugged into it

class UnionFind {
  constructor() {
    this.parent = new Map();
  }
  add(k) {
    if (!this.parent.has(k)) this.parent.set(k, k);
  }
  find(k) {
    let p = this.parent.get(k);
    if (p === undefined) return undefined;
    while (p !== this.parent.get(p)) {
      this.parent.set(p, this.parent.get(this.parent.get(p)));
      p = this.parent.get(p);
    }
    return p;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== undefined && rb !== undefined && ra !== rb) this.parent.set(ra, rb);
  }
}

export const pinKey = (partId, pin) => `${partId}:${pin}`;

/**
 * @param project { parts: [{id,type,...}], wires: [{from:{part,pin}, to:{part,pin}}] }
 * @param geom    { pins(part) -> [{name, x, y}] in world coordinates }
 */
export function buildNetlist(project, geom) {
  const uf = new UnionFind();
  const pinsByPart = new Map();

  for (const part of project.parts) {
    const pins = geom.pins(part);
    pinsByPart.set(part.id, pins);
    for (const p of pins) uf.add(pinKey(part.id, p.name));
  }

  // Connections inside parts (breadboard strips, button legs, Uno GND pins...)
  for (const part of project.parts) {
    for (const group of CATALOG[part.type].internal?.(part.props) ?? []) {
      for (let i = 1; i < group.length; i++) uf.union(pinKey(part.id, group[0]), pinKey(part.id, group[i]));
    }
  }

  // Jumper wires
  for (const w of project.wires) uf.union(pinKey(w.from.part, w.from.pin), pinKey(w.to.part, w.to.pin));

  // Parts plugged into breadboard holes
  const holes = new Map(); // grid cell -> [{key, x, y}]
  const cell = (x, y) => `${Math.round(x / SNAP_DIST)},${Math.round(y / SNAP_DIST)}`;
  for (const part of project.parts) {
    if (part.type !== 'breadboard') continue;
    for (const p of pinsByPart.get(part.id)) {
      const c = cell(p.x, p.y);
      if (!holes.has(c)) holes.set(c, []);
      holes.get(c).push({ key: pinKey(part.id, p.name), x: p.x, y: p.y });
    }
  }
  const plugged = new Map(); // part pin key -> breadboard hole key
  if (holes.size) {
    for (const part of project.parts) {
      if (part.type === 'breadboard') continue;
      for (const p of pinsByPart.get(part.id)) {
        const [cx, cy] = cell(p.x, p.y).split(',').map(Number);
        let best = null;
        let bestD = SNAP_DIST;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (const h of holes.get(`${cx + dx},${cy + dy}`) ?? []) {
              const d = Math.hypot(h.x - p.x, h.y - p.y);
              if (d <= bestD) {
                bestD = d;
                best = h;
              }
            }
          }
        }
        if (best) {
          const key = pinKey(part.id, p.name);
          uf.union(key, best.key);
          plugged.set(key, best.key);
        }
      }
    }
  }

  // Resistors that a signal still gets through
  const small = project.parts.filter((p) => p.type === 'resistor' && Number(p.props?.value) <= 1000).map((p) => [`${p.id}:1`, `${p.id}:2`]);

  // Number the nets
  const netOf = new Map();
  const rootIndex = new Map();
  const members = [];
  for (const k of uf.parent.keys()) {
    const r = uf.find(k);
    if (!rootIndex.has(r)) {
      rootIndex.set(r, members.length);
      members.push([]);
    }
    const n = rootIndex.get(r);
    netOf.set(k, n);
    members[n].push(k);
  }

  // Which Arduino pin (if any) each net reaches
  const arduinoPinOfNet = new Map();
  const board = boardPart(project);
  if (board) {
    for (const p of pinsByPart.get(board.id)) {
      const num = BOARDS[board.type].pinNumber(p.name);
      if (num === null) continue;
      const net = netOf.get(pinKey(board.id, p.name));
      if (!arduinoPinOfNet.has(net)) arduinoPinOfNet.set(net, num);
    }
  }

  return {
    netOf,
    members,
    plugged,
    count: members.length,
    net: (partId, pin) => netOf.get(pinKey(partId, pin)),
    /** The nets that this pin gets its signal from: its own, and those behind a small resistor in the wire. */
    reach(partId, pin) {
      const nets = new Set([netOf.get(pinKey(partId, pin))]);
      for (const n of nets) {
        for (const ends of small) {
          const [a, b] = ends.map((k) => netOf.get(k));
          if (a === n) nets.add(b);
          else if (b === n) nets.add(a);
        }
      }
      return nets;
    },
    /** Arduino pin number wired to this part pin, or null. */
    arduinoPin(partId, pin) {
      const n = netOf.get(pinKey(partId, pin));
      return arduinoPinOfNet.has(n) ? arduinoPinOfNet.get(n) : null;
    },
  };
}
