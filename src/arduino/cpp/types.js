// C++ types as the translator sees them.
//
// { k } for simple types: void bool char i8 u8 i16 u16 i32 u32 i64 u64 f (float) d (64-bit double) String
// { k: 'arr', of, n }   { k: 'ptr', to }   { k: 'ref', to }   { k: 'fn', ret, params }
// { k: 'cls', d }  a struct or class of the sketch     { k: 'obj', name }  a class of a simulator library
// { k: 'enum', d }  { k: 'tp', name }  a template parameter    c: true = const
// dep: true = has parts that are only known later (array sizes, template parameters)

/** The board the sketch is translated for: an ESP32 has 32-bit ints, 64-bit doubles and an unsigned char. */
export const target = { wide: false };

const SIMPLE = {};
for (const k of ['void', 'bool', 'char', 'i8', 'u8', 'i16', 'u16', 'i32', 'u32', 'i64', 'u64', 'f', 'd', 'String', 'auto', 'null', 'init', 'va_list', 'bad']) SIMPLE[k] = { k };
export const T = (k) => SIMPLE[k];
export const constOf = (t) => (t.c ? t : { ...t, c: true });
export const plain = (t) => (t.c ? { ...t, c: false } : t);
export const arr = (of, n) => ({ k: 'arr', of, n, dep: !!of.dep || (typeof n === 'object' && n !== null) });
/** A pointer to a function is the function value itself. */
export const ptr = (to) => (to.k === 'fn' ? to : { k: 'ptr', to, dep: !!to.dep });
/** rv: && (may also hold a value that has no name). */
export const ref = (to, rv = false) => (to.k === 'ref' || to.k === 'fn' ? to : { k: 'ref', to, rv, dep: !!to.dep });
export const fnT = (ret, params, variadic = false) => ({ k: 'fn', ret, params, variadic, dep: !!ret.dep || params.some((p) => p.dep) });
export const obj = (name) => ({ k: 'obj', name });
export const cls = (d) => (d.type ??= { k: 'cls', d, dep: !!d.tparams || !!d.inT });

const NUM = new Set(['bool', 'char', 'i8', 'u8', 'i16', 'u16', 'i32', 'u32', 'i64', 'u64', 'f', 'd']);
/** Number kind of a type (an enum counts as its underlying int), or undefined. */
export const nk = (t) => (NUM.has(t.k) ? t.k : t.k === 'enum' ? (t.d.under ?? (target.wide ? 'i32' : 'i16')) : undefined);
export const isFloatKind = (k) => k === 'f' || k === 'd';
export const isNum = (t) => nk(t) !== undefined;
export const isInt = (t) => {
  const k = nk(t);
  return k !== undefined && !isFloatKind(k);
};
export const isCls = (t) => t.k === 'cls';
export const isObj = (t) => t.k === 'obj';
export const isPtr = (t) => t.k === 'ptr';
/** Handled by reference in JavaScript: the variable holds the object itself. */
export const isWhole = (t) => t.k === 'cls' || t.k === 'obj';
/** char* or char[]: text the C way. */
export const isCharPtr = (t) => t.k === 'ptr' && t.to.k === 'char';
export const isCharArr = (t) => t.k === 'arr' && t.of.k === 'char';
export const isText = (t) => t.k === 'String' || isCharPtr(t) || isCharArr(t);
/** What an array turns into when it is used as a value. */
export const decay = (t) => (t.k === 'arr' ? ptr(t.of) : t);

export function range(k) {
  switch (k) {
    case 'bool': return [0, 1];
    case 'char': return target.wide ? [0, 255] : [-128, 127];
    case 'i8': return [-128, 127];
    case 'u8': return [0, 255];
    case 'i16': return [-32768, 32767];
    case 'u16': return [0, 65535];
    case 'i32': return [-2147483648, 2147483647];
    case 'u32': return [0, 4294967295];
    case 'i64': return [-(2 ** 63), 2 ** 63 - 1];
    case 'u64': return [0, 2 ** 64];
  }
  return [-Infinity, Infinity];
}

const INT_KIND = () => (target.wide ? 'i32' : 'i16');
const UINT_KIND = () => (target.wide ? 'u32' : 'u16');
export const intT = () => T(INT_KIND());
export const uintT = () => T(UINT_KIND());
/** 'double' is a 32-bit float on the Uno. */
export const doubleT = () => T(target.wide ? 'd' : 'f');

const RANK = { i16: 0, u16: 1, i32: 2, u32: 3, i64: 4, u64: 5, f: 6, d: 7 };
export const promote = (k) => (k in RANK && RANK[k] >= 2 ? k : target.wide ? 'i32' : k === 'u16' ? k : 'i16');
export function common(a, b) {
  const p = promote(a);
  const q = promote(b);
  return RANK[p] >= RANK[q] ? p : q;
}

export function wrapInt(c, k) {
  switch (k) {
    case 'char': return target.wide ? `(${c}&255)` : `(${c}<<24>>24)`;
    case 'i8': return `(${c}<<24>>24)`;
    case 'u8': return `(${c}&255)`;
    case 'i16': return `(${c}<<16>>16)`;
    case 'u16': return `(${c}&65535)`;
    case 'i32': return `(${c}|0)`;
    case 'u32': return `((${c})>>>0)`; // >>> comes before & ^ | in JavaScript
    case 'i64': return `$.i64(${c})`;
    case 'u64': return `$.u64(${c})`;
    case 'bool': return `!!(${c})`;
  }
  return c;
}
/** The value a constant has after it is stored as this kind. */
export function wrapConst(v, k) {
  switch (k) {
    case 'bool': return !!v;
    case 'char': return target.wide ? v & 255 : (v << 24) >> 24;
    case 'i8': return (v << 24) >> 24;
    case 'u8': return v & 255;
    case 'i16': return (v << 16) >> 16;
    case 'u16': return v & 65535;
    case 'i32': return v | 0;
    case 'u32': return v >>> 0;
    case 'i64': return Number(BigInt.asIntN(64, BigInt(Number.isFinite(+v) ? Math.trunc(+v) : 0)));
    case 'u64': return Number(BigInt.asUintN(64, BigInt(Number.isFinite(+v) ? Math.trunc(+v) : 0)));
    case 'f': return Math.fround(+v);
  }
  return +v;
}

const ARRAY = { i8: 'Int8Array', u8: 'Uint8Array', bool: 'Uint8Array', i16: 'Int16Array', u16: 'Uint16Array', i32: 'Int32Array', u32: 'Uint32Array', f: 'Float32Array', d: 'Float64Array', i64: 'Float64Array', u64: 'Float64Array' };
/** Typed array that holds numbers of this kind. */
export const arrayOf = (k) => (k === 'char' ? (target.wide ? 'Uint8Array' : 'Int8Array') : ARRAY[k]);

const BYTES = { void: 1, bool: 1, char: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, i64: 8, u64: 8, f: 4, d: 8 };
/** [size, alignment] in bytes on the real board. */
export function layout(t) {
  switch (t.k) {
    case 'arr': {
      const [s, a] = layout(t.of);
      return [s * (t.n ?? 0), a];
    }
    case 'ptr': case 'ref': case 'fn': return target.wide ? [4, 4] : [2, 1];
    case 'String': return target.wide ? [16, 4] : [6, 1];
    case 'cls': return classLayout(t.d);
    case 'obj': return target.wide ? [16, 4] : [8, 1];
  }
  const n = BYTES[nk(t) ?? t.k] ?? 2;
  return [n, target.wide ? n : 1];
}
function classLayout(d) {
  if (d.size !== undefined) return [d.size, d.align];
  d.size = 0;
  d.align = 1;
  let at = 0;
  let align = 1;
  let unit = null; // the bit field unit being filled: { at, size, used }
  const place = (t) => {
    let [s, a] = layout(t);
    if (d.packed) a = 1;
    align = Math.max(align, a);
    if (d.kind === 'union') {
      at = Math.max(at, s);
      return 0;
    }
    at = Math.ceil(at / a) * a;
    const pos = at;
    at += s;
    return pos;
  };
  if (d.vtable) place({ k: 'ptr' });
  if (d.prints) place(intT()); // Print keeps an error number
  if (d.baseD) {
    const [s, a] = classLayout(d.baseD);
    align = Math.max(align, a);
    at = Math.max(at, s);
  }
  for (const f of d.fields.values()) {
    if (f.bits !== undefined) {
      const size = layout(f.t)[0] * 8;
      if (!unit || unit.used + f.bits > unit.size || d.kind === 'union') unit = { at: place(f.t), size, used: 0 };
      f.at = unit.at;
      f.bit = unit.used;
      unit.used += f.bits;
      continue;
    }
    unit = null;
    f.at = place(f.t);
  }
  d.align = align;
  d.size = Math.max(1, Math.ceil(at / align) * align);
  return [d.size, d.align];
}

const NAME = {
  void: 'void', bool: 'bool', char: 'char', i8: 'int8_t', u8: 'byte', i16: 'int', u16: 'unsigned int', i32: 'long', u32: 'unsigned long',
  i64: 'long long', u64: 'unsigned long long', f: 'float', d: 'double', String: 'String', auto: 'auto', null: 'nullptr_t', init: '{...}', va_list: 'va_list',
};
const WIDE_NAME = { ...NAME, i16: 'short', u16: 'unsigned short', i32: 'int', u32: 'unsigned int' };
/** The type as a sketch would write it (for messages). */
export function typeName(t) {
  const c = t.c && t.k !== 'ref' ? 'const ' : '';
  switch (t.k) {
    case 'arr': {
      let dims = '';
      let x = t;
      for (; x.k === 'arr'; x = x.of) dims += `[${typeof x.n === 'number' ? x.n : ''}]`;
      return typeName(x) + dims;
    }
    case 'ptr': return `${typeName(t.to)}*${t.c ? ' const' : ''}`;
    case 'ref': return `${typeName(t.to)}&`;
    case 'fn': return `${typeName(t.ret)} (*)(${t.params.map(typeName).join(', ')})`;
    case 'cls': case 'enum': return c + (t.d.name ?? '<unnamed>');
    case 'obj': case 'tp': return c + t.name;
  }
  return c + ((target.wide ? WIDE_NAME : NAME)[t.k] ?? t.k);
}

/** Text that is the same for the same type. Const only counts behind a pointer or reference (level 1); level -1 ignores it. */
export function typeKey(t, level = 0) {
  const c = level === 1 && t.c ? 'const ' : '';
  const next = level < 0 ? -1 : 1;
  switch (t.k) {
    case 'arr': return `A${t.n ?? ''}(${typeKey(t.of, level)})`;
    case 'ptr': return `${c}P(${typeKey(t.to, next)})`;
    case 'ref': return `R(${typeKey(t.to, next)})`;
    case 'fn': return `F${typeKey(t.ret, level < 0 ? -1 : 0)}(${t.params.map((p) => typeKey(p, level < 0 ? -1 : 0)).join(',')})`;
    case 'cls': case 'enum': return `${c}${t.k}${t.d.id}`;
    case 'obj': case 'tp': return `${c}${t.k}:${t.name}`;
  }
  return c + t.k;
}
/** Same type, whatever is const. */
export const same = (a, b) => a === b || typeKey(a, -1) === typeKey(b, -1);
