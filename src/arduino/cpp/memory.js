// Pointers, arrays and raw bytes of a running sketch. These functions become methods of the
// virtual board ($), where translated code calls them.
//
// A pointer is a Ptr { a, i }: a is a typed array, a plain array (texts, pointers) or an object,
// and i the place in it. A pointer to a struct, class or library object is the object itself:
// objects in an array know their array ($a) and their place in it ($i).
// "Raw" objects keep their numbers in real bytes ($v), because the sketch looks at them that way.

import { LETTERS } from './libs/adafruit.js';

/** Something the sketch does wrong while it runs. The simulator shows it with the line. */
export class SketchError extends Error {}

export class Ptr {
  constructor(a, i) {
    this.a = a;
    this.i = i;
  }
}

const NULL_POINTER = "this pointer is null: it doesn't point to anything";
const typed = (a) => ArrayBuffer.isView(a) && !(a instanceof DataView);

/** Numbers in bytes that don't start where JavaScript wants them (packed structs, buf + 1). */
function loose(buffer, at, Ctor, n) {
  const v = new DataView(buffer);
  const size = Ctor.BYTES_PER_ELEMENT;
  const kind = Ctor.name.replace('Array', '');
  const own = {
    length: n, buffer, byteOffset: at, byteLength: n * size, BYTES_PER_ELEMENT: size, loose: Ctor,
    subarray: (from, to = n) => loose(buffer, at + from * size, Ctor, to - from),
    set(list) {
      for (let k = 0; k < list.length && k < n; k++) v[`set${kind}`](at + k * size, list[k], true);
    },
  };
  return new Proxy(own, {
    get(o, k) {
      if (typeof k === 'symbol' || !/^\d+$/.test(k)) return o[k];
      return k < n ? v[`get${kind}`](at + k * size, true) : undefined;
    },
    set(o, k, x) {
      if (!/^\d+$/.test(k)) o[k] = x;
      else if (k < n) v[`set${kind}`](at + k * size, x, true);
      return true;
    },
  });
}
/** n numbers of a type at a place in memory. */
function view(buffer, at, Ctor, n) {
  return at % Ctor.BYTES_PER_ELEMENT ? loose(buffer, at, Ctor, n) : new Ctor(buffer, at, n);
}

/** What lies behind the end of an array of objects. A loop may compare with it, but not use it. */
const ends = new WeakMap();
function past(owner, a, i) {
  let map = ends.get(owner);
  if (!map) ends.set(owner, (map = new Map()));
  if (!map.has(i)) {
    const stop = () => {
      throw new SketchError(a ? `this is outside the array: it has ${a.length} element${a.length === 1 ? '' : 's'}, and this is number ${i} (counting from 0)` : 'this pointer points behind its object');
    };
    const at = { $a: a, $i: i, $of: owner };
    map.set(i, new Proxy(at, { get: (o, k) => (k in o || typeof k === 'symbol' ? o[k] : k === '$v' || k === 'a' ? undefined : stop()), set: stop }));
  }
  return map.get(i);
}
/** Objects of an array learn where they are; raw ones get one block of memory together. */
function link(list) {
  const C = list[0]?.$v && list[0].constructor;
  if (C) {
    const all = new DataView(new ArrayBuffer(C.$size * list.length));
    list.forEach((o, i) => (list[i] = new C(all, i * C.$size).$set(o)));
  }
  list.forEach((o, i) => {
    if (o === null || typeof o !== 'object') return;
    o.$a = list;
    o.$i = i;
  });
  return list;
}
function count(n) {
  if (!(n >= 0) || n > 4e6) throw new SketchError(`an array of ${n} elements can't be made`);
  return n;
}
function nested(dims, at, make) {
  const list = Array.from({ length: count(dims[at]) }, () => (at + 1 < dims.length ? nested(dims, at + 1, make) : make()));
  return at + 1 < dims.length ? list : link(list);
}

/** The bytes a pointer points to: { buffer, at }, or null if there are none (texts, pointers). */
function block(p) {
  if (p === null) throw new SketchError(NULL_POINTER);
  if (p.$v) return { buffer: p.$v.buffer, at: p.$v.byteOffset };
  let { a, i } = p instanceof Ptr ? p : { a: p, i: 0 };
  while (Array.isArray(a) && typeof i === 'number' && (typed(a[i]) || Array.isArray(a[i]))) [a, i] = [a[i], 0];
  if (a?.buffer) return { buffer: a.buffer, at: a.byteOffset + i * a.BYTES_PER_ELEMENT };
  if (Array.isArray(a) && a[i]?.$v) return block(a[i]);
  if (typeof i === 'string' && a.$v && i in a.constructor.$at) return { buffer: a.$v.buffer, at: a.$v.byteOffset + a.constructor.$at[i] };
  return null;
}
function bytesAt(p, n) {
  const b = block(p);
  if (!b) return null;
  return new Uint8Array(b.buffer, b.at, Math.max(0, Math.min(n, b.buffer.byteLength - b.at)));
}
const LOOK = 'the simulator can\'t look at this byte by byte';

let nextAddress = 0x0100;
const addresses = new WeakMap();

export const MEMORY = {
  // ---------- pointers

  p(a, i = 0) {
    return a.$f ? new Ptr(a.$f, a.$at + i) : new Ptr(a, i);
  },
  move(p, n) {
    if (p === null) throw new SketchError(NULL_POINTER);
    return new Ptr(p.a, p.i + n);
  },
  same(p, q) {
    if (p === q) return true;
    if (p === null || q === null) return false;
    if (!(p instanceof Ptr) || !(q instanceof Ptr)) return this.addr(p) === this.addr(q);
    if (p.a === q.a) return p.i === q.i;
    return !!p.a.buffer && p.a.buffer === q.a.buffer && this.addr(p) === this.addr(q);
  },
  /** How many elements lie between two pointers. */
  sub(p, q) {
    if (p === null || q === null) throw new SketchError(NULL_POINTER);
    if (p.a === q.a) return p.i - q.i;
    return Math.trunc((this.addr(p) - this.addr(q)) / (p.a.BYTES_PER_ELEMENT ?? 1));
  },
  /** A number that stands for the address. */
  addr(p) {
    if (p === null) return 0;
    if (p.$number !== undefined) return p.$number;
    let owner = p;
    let at = 0;
    if (p.$of) [owner, at] = [p.$of, p.$i];
    else if (p instanceof Ptr) {
      owner = p.a.buffer ?? p.a;
      at = p.a.buffer ? p.a.byteOffset + p.i * p.a.BYTES_PER_ELEMENT : typeof p.i === 'number' ? p.i * 2 : [...p.i].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 61, 0);
    } else if (p.$v) [owner, at] = [p.$v.buffer, p.$v.byteOffset];
    else if (p.buffer) [owner, at] = [p.buffer, p.byteOffset];
    if (!addresses.has(owner)) {
      addresses.set(owner, nextAddress);
      nextAddress += 64;
    }
    return (this.wide ? 0x3ffb0000 : 0) + addresses.get(owner) + at;
  },

  /** A number that travels as a pointer. addr() gives it back. */
  fakePointer: (n) => (n ? { $number: Number(n) } : null),

  // ---------- objects

  linked: link,
  objects(size, make) {
    return nested(Array.isArray(size) ? size : [size], 0, make);
  },
  *built(size, make, ctor) {
    const all = this.objects(size, make);
    const run = function* (list) {
      for (const o of list) {
        if (Array.isArray(o)) yield* run(o);
        else yield* ctor(o);
      }
    };
    yield* run(all);
    return all;
  },
  first(list) {
    return list[0] ?? past(list, list, 0);
  },
  oat(list, n) {
    return list[n] ?? past(list, list, n);
  },
  omove(o, n) {
    if (o === null) throw new SketchError(NULL_POINTER);
    if (!n) return o;
    if (o.$a) return this.oat(o.$a, o.$i + n);
    if (o.$v) {
      const C = o.constructor;
      const at = o.$v.byteOffset + n * C.$size;
      if (at >= 0 && at + C.$size <= o.$v.buffer.byteLength) return new C(new DataView(o.$v.buffer), at);
    }
    const from = o.$of ?? o;
    const i = (o.$of ? o.$i : 0) + n;
    return i ? past(from, null, i) : from;
  },
  osub(p, q) {
    if (p === null || q === null) throw new SketchError(NULL_POINTER);
    if (p.$v && q.$v) return (p.$v.byteOffset - q.$v.byteOffset) / p.constructor.$size;
    return (p.$i ?? 0) - (q.$i ?? 0);
  },
  oput(p, v) {
    if (p === null) throw new SketchError(NULL_POINTER);
    if (!p.$a) throw new SketchError("this object can't be replaced in the simulator");
    p.$a[p.$i] = v;
    v.$a = p.$a;
    v.$i = p.$i;
    return v;
  },
  /** Element n of an array of arrays or objects. */
  el(a, n) {
    const r = a[n];
    if (r !== undefined) return r;
    const one = a[0];
    if (typed(one)) return new one.constructor(0);
    if (Array.isArray(one)) return [];
    return past(a, a, n);
  },
  *del(o, heap, many) {
    if (o === null || o === undefined) return;
    if (many && o.$a) {
      for (const x of [...o.$a].reverse()) if (x.$dtor) yield* x.$dtor(x);
      return;
    }
    if (o.$dtor) yield* o.$dtor(o);
  },
  *delAs(C, o) {
    if (C.prototype.$dtor) yield* C.prototype.$dtor(o);
  },

  /** Makes a class of the sketch that inherits from Print printable: print() hands its text to write(). */
  printer(C) {
    Object.assign(C.prototype, {
      *out(s) {
        if (this.$v_writeAll) return yield* this.$v_writeAll(this, new Ptr(Uint8Array.from(s, (c) => c.charCodeAt(0)), 0), s.length);
        let n = 0;
        for (let i = 0; i < s.length; i++) {
          const did = yield* this.$v_write(this, s.charCodeAt(i) & 255);
          if (!did) break;
          n += did;
        }
        return n;
      },
      flush() {},
      availableForWrite: () => 0,
    });
  },

  // ---------- arrays

  filled(dims, v) {
    const make = (k) => (k + 1 < dims.length ? Array.from({ length: count(dims[k]) }, () => make(k + 1)) : new Array(count(dims[k])).fill(v));
    return make(0);
  },
  /** Rows (of rows …) that share one block of memory. */
  grid(flat, dims) {
    const make = (k, at, size) => {
      if (k === dims.length - 1) {
        const row = flat.subarray(at, at + dims[k]);
        row.$f = flat;
        row.$at = at;
        return row;
      }
      const part = size / dims[k];
      return Array.from({ length: dims[k] }, (_, i) => make(k + 1, at + i * part, part));
    };
    return make(0, 0, flat.length);
  },
  nums(Ctor, n, vals) {
    const a = new Ctor(n);
    a.set(vals);
    return a;
  },
  carr(n, text, Ctor) {
    const a = new Ctor(n);
    for (let i = 0; i < text.length && i < n; i++) a[i] = text.charCodeAt(i);
    return a;
  },
  copy(a) {
    if (typed(a)) return a.slice();
    return link(a.map((x) => (Array.isArray(x) || typed(x) ? this.copy(x) : x?.$set ? new x.constructor().$set(x) : x)));
  },
  copyInto(to, from) {
    if (to.buffer) {
      to.set(from);
      return;
    }
    for (let i = 0; i < to.length; i++) {
      if (Array.isArray(to[i]) || to[i]?.buffer) this.copyInto(to[i], from[i]);
      else if (to[i]?.$set) to[i].$set(from[i]);
      else to[i] = from[i];
    }
  },

  // ---------- the bytes of a value

  bytes: (v, at, size) => (v ? new DataView(v.buffer, v.byteOffset + at, Math.min(size, v.byteLength - at)) : new DataView(new ArrayBuffer(size))),
  copyBytes(to, from, n) {
    new Uint8Array(to.buffer, to.byteOffset, n).set(new Uint8Array(from.buffer, from.byteOffset, n));
  },
  get(v, at, kind) {
    switch (kind) {
      case 'bool': return v.getUint8(at) !== 0;
      case 'i8': return v.getInt8(at);
      case 'u8': return v.getUint8(at);
      case 'i16': return v.getInt16(at, true);
      case 'u16': return v.getUint16(at, true);
      case 'i32': return v.getInt32(at, true);
      case 'u32': return v.getUint32(at, true);
      case 'i64': return Number(v.getBigInt64(at, true));
      case 'u64': return Number(v.getBigUint64(at, true));
      case 'f': return v.getFloat32(at, true);
    }
    return v.getFloat64(at, true);
  },
  put(v, at, kind, x) {
    switch (kind) {
      case 'bool': return v.setUint8(at, x ? 1 : 0);
      case 'i8': case 'u8': return v.setUint8(at, x);
      case 'i16': case 'u16': return v.setUint16(at, x, true);
      case 'i32': case 'u32': return v.setUint32(at, x, true);
      case 'i64': case 'u64': return v.setBigInt64(at, BigInt.asIntN(64, BigInt(x)), true);
      case 'f': return v.setFloat32(at, x, true);
    }
    return v.setFloat64(at, x, true);
  },
  getBits(v, at, bit, bits, signed) {
    let x = 0;
    for (let k = 0; k < bits; k++) x |= ((v.getUint8(at + ((bit + k) >> 3)) >> ((bit + k) & 7)) & 1) << k;
    return signed ? (x << (32 - bits)) >> (32 - bits) : x >>> 0;
  },
  setBits(v, at, bit, bits, x) {
    for (let k = 0; k < bits; k++) {
      const o = at + ((bit + k) >> 3);
      const m = 1 << ((bit + k) & 7);
      v.setUint8(o, (x >> k) & 1 ? v.getUint8(o) | m : v.getUint8(o) & ~m);
    }
  },
  /** An array that is part of a raw object. */
  inside(v, at, dims, size, mk) {
    const n = dims.reduce((x, y) => x * y, 1);
    if (mk.BYTES_PER_ELEMENT) {
      const flat = view(v.buffer, v.byteOffset + at, mk, n);
      return dims.length > 1 ? this.grid(flat, dims) : flat;
    }
    let k = 0;
    const make = (d) => {
      const list = Array.from({ length: dims[d] }, () => (d + 1 < dims.length ? make(d + 1) : mk(at + size * k++)));
      if (d + 1 === dims.length) list.forEach((o, i) => Object.assign(o, { $a: list, $i: i }));
      return list;
    };
    return make(0);
  },
  /** The same memory, looked at as numbers of another type. */
  as(p, Ctor) {
    if (p === null) return null;
    if (p instanceof Ptr && p.a instanceof Ctor) return p;
    const b = block(p);
    if (!b) throw new SketchError(LOOK);
    const size = Ctor.BYTES_PER_ELEMENT;
    const start = b.at % size;
    return new Ptr(view(b.buffer, start, Ctor, Math.floor((b.buffer.byteLength - start) / size)), (b.at - start) / size);
  },
  asObject(p, C) {
    if (p === null) return null;
    if (p instanceof C) return p;
    const b = block(p);
    if (!b) throw new SketchError(LOOK);
    if (b.at + C.$size > b.buffer.byteLength) throw new SketchError(`there are only ${b.buffer.byteLength - b.at} bytes here, but this type needs ${C.$size}`);
    return new C(new DataView(b.buffer), b.at);
  },

  // ---------- memcpy() and friends

  memcpy(d, s, n) {
    const to = bytesAt(d, n);
    const from = bytesAt(s, n);
    if (to && from) to.set(from.length > to.length ? from.subarray(0, to.length) : from);
    else if (!to && !from) this.plainCopy(d, s, n);
    else throw new SketchError(LOOK);
    return d;
  },
  /** Texts and pointers have no bytes: they are copied one by one. */
  plainCopy(d, s, n) {
    if (!(d instanceof Ptr) || !(s instanceof Ptr) || !Array.isArray(d.a) || !Array.isArray(s.a)) throw new SketchError(LOOK);
    const each = typeof s.a[s.i] === 'string' ? (this.wide ? 16 : 6) : this.wide ? 4 : 2;
    const list = s.a.slice(s.i, s.i + Math.floor(n / each));
    list.forEach((x, k) => d.i + k < d.a.length && (d.a[d.i + k] = x));
  },
  memset(p, v, n) {
    const to = bytesAt(p, n);
    if (to) to.fill(v & 255);
    else if (p instanceof Ptr && Array.isArray(p.a) && (v & 255) === 0) {
      const text = typeof p.a[p.i] === 'string';
      const each = text ? (this.wide ? 16 : 6) : this.wide ? 4 : 2;
      for (let k = 0; k < Math.floor(n / each) && p.i + k < p.a.length; k++) p.a[p.i + k] = text ? '' : null;
    } else throw new SketchError(LOOK);
    return p;
  },
  memcmp(p, q, n) {
    const a = bytesAt(p, n);
    const b = bytesAt(q, n);
    if (!a || !b) throw new SketchError(LOOK);
    for (let k = 0; k < n; k++) if ((a[k] ?? 0) !== (b[k] ?? 0)) return (a[k] ?? 0) - (b[k] ?? 0);
    return 0;
  },
  memchr(p, c, n) {
    const a = bytesAt(p, n);
    const k = a ? a.indexOf(c & 255) : -1;
    return k < 0 ? null : this.move(p instanceof Ptr ? p : this.as(p, Uint8Array), k);
  },
  /** What malloc() has handed out so far has to fit next to the global variables and the stack. */
  malloc(n) {
    const size = n + 2;
    const { used } = this.program.memory ?? { used: 0 };
    if (this.heap + size > (this.wide ? 300000 - used : 1880 - used)) return null;
    const a = new Uint8Array(Math.max(1, n));
    this.reserve(size);
    a.$heap = size;
    return new Ptr(a, 0);
  },
  reserve(size) {
    this.heap += size;
    this.longest -= size;
  },
  calloc(n, size) {
    return this.malloc(n * size);
  },
  realloc(p, n) {
    const to = this.malloc(n);
    if (p !== null && to) this.memcpy(to, p, n);
    if (to) this.free(p);
    return to;
  },
  free(p) {
    const size = p?.a?.$heap;
    if (!size) return;
    p.a.$heap = 0;
    this.reserve(-size);
  },
  /** Column i (0 to 4) of a letter in the font of Adafruit_GFX: one bit for each dot. */
  letterColumn: (c, i) => LETTERS[c * 5 + i] ?? 0,

  // ---------- 64-bit numbers (exact up to 2^53, like every JavaScript number)

  i64(x) {
    x = Math.trunc(x);
    return x >= -(2 ** 63) && x < 2 ** 63 ? x + 0 : Number(BigInt.asIntN(64, BigInt(Number.isFinite(x) ? x : 0)));
  },
  u64(x) {
    x = Math.trunc(x);
    return x >= 0 && x < 2 ** 64 ? x : Number(BigInt.asUintN(64, BigInt(Number.isFinite(x) ? x : 0)));
  },
  bits64(op, a, b) {
    const [x, y] = [BigInt(a), BigInt(b)];
    return Number(op === '&' ? x & y : op === '|' ? x | y : x ^ y);
  },
  /** 1UL << n */
  bv: (n) => (n < 0 || n > 31 ? 0 : (1 << n) >>> 0),
};

/** A JavaScript error of a running sketch, in words that help. */
export function explain(e) {
  if (e instanceof SketchError) return e.message;
  const text = e?.message ?? String(e);
  if (e instanceof RangeError && /call stack/i.test(text)) return 'too much recursion (a function keeps calling itself)';
  if (e instanceof RangeError && /array length|allocation/i.test(text)) return "an array of this size can't be made";
  if (e instanceof TypeError && /\bnull\b/.test(text)) return NULL_POINTER;
  if (e instanceof TypeError && /\bundefined\b/.test(text)) return "this uses something that isn't there: a place outside an array, or a pointer that was never set";
  return text;
}
