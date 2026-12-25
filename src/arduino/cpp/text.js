// Text and numbers the way the real boards show them. Text is a JavaScript string with one
// character per byte. The functions in TEXT become methods of the virtual board ($).
import { Ptr, SketchError } from './memory.js';

const f32 = Math.fround;

// ---------------------------------------------------------------- numbers → text

/** Serial.print(float, digits), step by step like Print::printFloat() (the Uno only has 32-bit floats). */
export function printFloat(v, digits, wide) {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return 'inf';
  if (v > 4294967040 || v < -4294967040) return 'ovf';
  const f = wide ? (x) => x : f32;
  digits &= 255;
  let n = f(v);
  let s = '';
  if (n < 0) {
    s = '-';
    n = -n;
  }
  let half = 0.5;
  for (let i = 0; i < digits; i++) half = f(half / 10);
  n = f(n + half);
  const whole = Math.trunc(n);
  let rest = f(n - f(whole));
  s += whole;
  if (digits) s += '.';
  while (digits-- > 0) {
    rest = f(rest * 10);
    const d = Math.trunc(rest);
    s += d;
    rest = f(rest - d);
  }
  return s;
}

const DIGIT = (d) => String.fromCharCode(d < 10 ? d + 48 : d + 55);
/** Serial.print(number, base) */
export function printInt(v, base, bits, wide) {
  base &= 255;
  if (base === 0 && !wide) return String.fromCharCode(v & 255);
  if (base < 2 || base === 10) return String(v);
  if (v < 0) v = bits === 64 ? Number(BigInt.asUintN(64, BigInt(v))) : v >>> 0;
  let s = '';
  for (let n = BigInt(v), b = BigInt(base); n > 0n; n /= b) s = DIGIT(Number(n % b)) + s;
  return s || '0';
}
/** itoa() and String(number, base): negative numbers only have a - in base 10. */
export function itos(v, base, bits) {
  if (base < 2 || base > 36) return '';
  v = Math.trunc(+v);
  if (base === 10) return String(v);
  return (v < 0 ? BigInt.asUintN(bits, BigInt(v)) : BigInt(v)).toString(base);
}

/** dtostrf(), which String(float) also uses. */
export function dtostrf(v, width, prec, wide) {
  if (wide) return espFloat(v, width, prec);
  const s = avrFloat(v, prec);
  return width < 0 ? s.padEnd(-width) : s.padStart(width);
}
/** The Uno knows a float to 8 digits; the ones after that are 0. */
function avrFloat(v, prec) {
  if (Number.isNaN(v)) return 'NAN';
  const sign = v < 0 || Object.is(v, -0) ? '-' : '';
  if (!Number.isFinite(v)) return `${sign}INF`;
  const a = Math.abs(v);
  const before = a === 0 ? 1 : Math.floor(Math.log10(a)) + 1;
  if (before > 8) return `${sign}${BigInt(Number(a.toPrecision(8)))}${prec ? `.${'0'.repeat(prec)}` : ''}`;
  const known = Math.min(prec, 8 - before);
  return sign + a.toFixed(known) + (prec > known ? (known ? '' : '.') + '0'.repeat(prec - known) : '');
}
function espFloat(v, width, prec) {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return 'inf';
  let fill = width - (prec > 0 ? prec + 1 : 0);
  const negative = v < 0;
  if (negative) {
    fill--;
    v = -v;
  }
  let half = 2;
  for (let i = 0; i < prec; i++) half *= 10;
  v += 1 / half;
  let ten = 1;
  let count = 1;
  while (v >= 10 * ten) {
    ten *= 10;
    count++;
  }
  v /= ten;
  fill -= count;
  let s = ' '.repeat(Math.max(0, fill)) + (negative ? '-' : '');
  count += prec;
  while (count-- > 0) {
    const d = Math.min(9, Math.trunc(v));
    s += d;
    if (count === prec && prec > 0) s += '.';
    v = (v - d) * 10;
  }
  return s;
}

// ---------------------------------------------------------------- printf()

/** The values behind the format text, laid out in memory the way the board does it. So a wrong
 *  %d prints the same wrong number as on the real board. kinds: i int, l long, q 64 bits, f float, p text or pointer */
export class VarArgs {
  constructor(kinds, vals, wide) {
    this.wide = wide;
    this.at = 0;
    this.things = [];
    this.v = new DataView(new ArrayBuffer(16 * vals.length + 16));
    let at = 0;
    vals.forEach((x, k) => {
      const kind = kinds[k];
      if (wide && (kind === 'q' || kind === 'f')) at = Math.ceil(at / 8) * 8;
      if (kind === 'f') {
        if (wide) this.v.setFloat64(at, x, true);
        else this.v.setFloat32(at, x, true);
        at += wide ? 8 : 4;
      } else if (kind === 'q') {
        this.v.setBigInt64(at, BigInt.asIntN(64, BigInt(Math.trunc(x))), true);
        at += 8;
      } else if (kind === 'l' || wide) {
        this.v.setInt32(at, kind === 'p' ? this.keep(x) : Number(x), true);
        at += 4;
      } else {
        this.v.setInt16(at, kind === 'p' ? this.keep(x) : Number(x), true);
        at += 2;
      }
    });
    this.end = at;
  }
  /** A text or pointer gets a number that stands for its address. */
  keep(x) {
    if (x === null) return 0;
    this.things.push(x);
    return (this.wide ? 0x3ffc0000 : 0x0500) + this.things.length * 4;
  }
  take(size) {
    if (this.wide && size === 8) this.at = Math.ceil(this.at / 8) * 8;
    const { at } = this;
    this.at += size;
    return at + size <= this.v.byteLength ? at : 0;
  }
  int() {
    return this.wide ? this.long() : this.v.getInt16(this.take(2), true);
  }
  long() {
    return this.v.getInt32(this.take(4), true);
  }
  long64() {
    return Number(this.v.getBigInt64(this.take(8), true));
  }
  double() {
    return this.wide ? this.v.getFloat64(this.take(8), true) : this.v.getFloat32(this.take(4), true);
  }
  /** The text or pointer that was given, or undefined when something else was. */
  thing() {
    const n = this.int();
    this.address = n;
    if (n === 0) return null;
    return this.things[(n - (this.wide ? 0x3ffc0000 : 0x0500)) / 4 - 1];
  }
  copy() {
    return Object.assign(Object.create(VarArgs.prototype), this);
  }
}

/** toFixed(), but a number exactly in the middle goes to the even digit, as in C. */
function fixed(a, prec) {
  const x = a * 10 ** prec;
  if (x < 2 ** 52 && x % 1 === 0.5 && x / 10 ** prec === a && Math.floor(x) % 2 === 0) return (Math.floor(x) / 10 ** prec).toFixed(prec);
  return a.toFixed(Math.min(100, prec));
}
function floatText(v, conv, prec, alt) {
  const low = conv.toLowerCase();
  if (prec < 0) prec = 6;
  if (Number.isNaN(v)) return 'nan';
  const a = Math.abs(v);
  if (!Number.isFinite(v)) return 'inf';
  const exp = (p) => a.toExponential(Math.min(100, p)).replace(/e([+-])(\d)$/, 'e$10$2');
  if (low === 'f') return a >= 1e21 ? BigInt(a).toString() + (prec ? `.${'0'.repeat(prec)}` : '') : fixed(a, prec);
  if (low === 'e') return exp(prec);
  prec = prec || 1;
  const e = a === 0 ? 0 : Number(a.toExponential(prec - 1).split('e')[1]);
  let s = e < -4 || e >= prec ? exp(prec - 1) : fixed(a, prec - 1 - e);
  if (!alt && s.includes('.')) s = s.replace(/\.?0+(e|$)/, '$1');
  return s;
}

const SPEC = /%([-+ 0#']*)(\d+|\*)?(?:\.(\d*|\*))?(hh|h|ll|l|z|t|j|L|q)?([a-zA-Z%])/g;
export function format(text, va, wide) {
  const args = va ?? new VarArgs('', [], wide);
  return text.replace(SPEC, (all, flags, width, precision, len = '', conv) => {
    if (conv === '%') return '%';
    let w = width === '*' ? args.int() : +(width ?? 0);
    if (w < 0) {
      flags += '-';
      w = -w;
    }
    const prec = precision === undefined ? -1 : precision === '*' ? args.int() : +precision;
    const wide64 = wide && (len === 'll' || len === 'q' || len === 'j');
    const long = len === 'l' || (!wide && len === 'll');
    let s;
    let sign = '';
    let zero = flags.includes('0') && !flags.includes('-');
    switch (conv) {
      case 'd': case 'i': {
        let v = wide64 ? args.long64() : long ? args.long() : args.int();
        if (len === 'hh') v = (v << 24) >> 24;
        else if (len === 'h') v = (v << 16) >> 16;
        s = String(Math.abs(v));
        sign = v < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        break;
      }
      case 'u': case 'x': case 'X': case 'o': case 'b': {
        let v = wide64 ? args.long64() : long ? args.long() : args.int();
        if (len === 'hh') v &= 255;
        else if (len === 'h') v &= 65535;
        const n = BigInt.asUintN(wide64 ? 64 : long || wide ? 32 : 16, BigInt(v));
        s = n.toString({ u: 10, o: 8, b: 2 }[conv] ?? 16);
        if (flags.includes('#') && n) sign = { x: '0x', X: '0X', o: '0', b: '0b' }[conv] ?? '';
        if (conv === 'X') s = s.toUpperCase();
        break;
      }
      case 'c':
        s = String.fromCharCode(args.int() & 255);
        zero = false;
        break;
      case 's': case 'S': {
        const x = args.thing();
        s = x === null ? (wide ? '(null)' : '') : x === undefined ? '' : typeof x === 'string' ? x : TEXT.cs(x);
        if (prec >= 0) s = s.slice(0, prec);
        zero = false;
        break;
      }
      case 'p':
        args.thing();
        s = `0x${(args.address >>> 0).toString(16)}`;
        zero = false;
        break;
      case 'f': case 'F': case 'e': case 'E': case 'g': case 'G': {
        const v = args.double();
        if (!wide) {
          s = '?'; // the Uno's printf leaves decimals out to save memory: use dtostrf()
          zero = false;
          break;
        }
        s = floatText(v, conv, prec, flags.includes('#'));
        sign = v < 0 || Object.is(v, -0) ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        if (!Number.isFinite(v)) zero = false;
        if (conv < 'a') s = s.toUpperCase();
        break;
      }
      case 'n': return '';
      default: return all;
    }
    if (prec >= 0 && 'diuxXob'.includes(conv)) {
      s = prec === 0 && s === '0' ? '' : s.padStart(prec, '0');
      zero = false;
    }
    if (zero) s = s.padStart(w - sign.length, '0');
    s = sign + s;
    return flags.includes('-') ? s.padEnd(w) : s.padStart(w);
  });
}

// ---------------------------------------------------------------- text → numbers

/** strtol(): { v, end } */
export function parseLong(s, base = 10) {
  const m = /^[ \t\n\v\f\r]*([+-]?)(0[xX](?=[0-9a-fA-F]))?/.exec(s);
  let at = m[0].length;
  if (m[2] && base !== 0 && base !== 16) at -= 2;
  else if (m[2]) base = 16;
  if (base === 0) base = s[at] === '0' ? 8 : 10;
  const from = at;
  let v = 0n;
  for (; at < s.length; at++) {
    const d = parseInt(s[at], 36);
    if (!(d < base)) break;
    v = v * BigInt(base) + BigInt(d);
  }
  return { v: m[1] === '-' ? -v : v, end: at > from ? at : 0 };
}
const FLOAT = /^[ \t\n\v\f\r]*[+-]?(\d+\.?\d*(e[+-]?\d+)?|\.\d+(e[+-]?\d+)?|inf(inity)?|nan)/i;
export function parseDouble(s) {
  const m = FLOAT.exec(s);
  if (!m) return { v: 0, end: 0 };
  const t = m[0].trim().toLowerCase();
  const v = t.includes('nan') ? NaN : t.includes('inf') ? (t[0] === '-' ? -Infinity : Infinity) : Number(t);
  return { v, end: m[0].length };
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---------------------------------------------------------------- methods of the board

const between = (lo, hi) => (c) => c >= lo && c <= hi;
const digit = between(48, 57);
const upper = between(65, 90);
const lower = between(97, 122);
const alpha = (c) => upper(c) || lower(c);
/** isDigit(c), isAlpha(c)… */
const IS = {
  digit, upper, lower, alpha,
  alnum: (c) => digit(c) || alpha(c),
  space: (c) => c === 32 || (c >= 9 && c <= 13),
  blank: (c) => c === 32 || c === 9,
  ascii: between(0, 127),
  cntrl: (c) => (c >= 0 && c < 32) || c === 127,
  graph: between(33, 126),
  print: between(32, 126),
  punct: (c) => c > 32 && c < 127 && !digit(c) && !alpha(c),
  xdigit: (c) => digit(c) || between(65, 70)(c) || between(97, 102)(c),
};

function need(p) {
  if (p === null) throw new SketchError("this text is null: it doesn't point to anything");
  return p;
}
const reverse = (s) => [...s].reverse().join('');

export const TEXT = {
  is: IS,
  toupper: (c) => (lower(c) ? c - 32 : c),
  tolower: (c) => (upper(c) ? c + 32 : c),

  // ---------- C texts: bytes up to a 0

  /** The text a char* points to. */
  cs(p) {
    if (p === null) return '';
    if (typeof p === 'string') return p;
    let { a, i } = p;
    if (a === undefined) [a, i] = [p, 0]; // a char array itself
    if (typeof i === 'string') return a[i] ? String.fromCharCode(a[i] & 255) : '';
    let s = '';
    for (let c; (c = a[i]); i++) s += String.fromCharCode(c & 255);
    return s;
  },
  /** n bytes as text, whatever they are. */
  text(p, n) {
    let { a, i } = need(p);
    if (a === undefined) [a, i] = [p, 0];
    let s = '';
    for (let k = 0; k < n; k++) s += String.fromCharCode((a[i + k] ?? 0) & 255);
    return s;
  },
  /** A text in memory, with the 0 at its end → pointer. */
  lit(s) {
    return new Ptr(this.carr(s.length + 1, s, this.wide ? Uint8Array : Int8Array), 0);
  },
  /** Writes text and a 0 behind it: at most `max` bytes, and only as far as the array goes. */
  puts(p, s, max = Infinity) {
    const { a, i } = need(p);
    if (max <= 0) return p;
    if (typeof i === 'string') {
      a[i] = s.length ? s.charCodeAt(0) : 0;
      return p;
    }
    const n = Math.min(s.length, max - 1);
    for (let k = 0; k < n; k++) a[i + k] = s.charCodeAt(k);
    a[i + n] = 0;
    return p;
  },
  strncpy(p, s, n) {
    const { a, i } = need(p);
    for (let k = 0; k < n; k++) a[i + k] = k < s.length ? s.charCodeAt(k) : 0;
    return p;
  },
  strcat(p, s, n = Infinity) {
    this.puts(this.move(need(p), this.cs(p).length), s.slice(0, n));
    return p;
  },
  strlcat(p, s, size) {
    const has = this.cs(p).length;
    if (has < size) this.puts(this.move(p, has), s, size - has);
    return Math.min(has, size) + s.length;
  },
  strlcpy(p, s, size) {
    this.puts(p, s, size);
    return s.length;
  },
  strcmp(a, b, n = Infinity) {
    for (let k = 0; k < n; k++) {
      const x = k < a.length ? a.charCodeAt(k) : 0;
      const y = k < b.length ? b.charCodeAt(k) : 0;
      if (x !== y || !x) return x - y;
    }
    return 0;
  },
  strcasecmp(a, b, n) {
    return this.strcmp(a.toLowerCase(), b.toLowerCase(), n);
  },
  strchr(p, c) {
    const s = this.cs(need(p));
    const k = (c & 255) === 0 ? s.length : s.indexOf(String.fromCharCode(c & 255));
    return k < 0 ? null : this.move(p, k);
  },
  strrchr(p, c) {
    const s = this.cs(need(p));
    const k = (c & 255) === 0 ? s.length : s.lastIndexOf(String.fromCharCode(c & 255));
    return k < 0 ? null : this.move(p, k);
  },
  strstr(p, s) {
    const k = this.cs(need(p)).indexOf(s);
    return k < 0 ? null : this.move(p, k);
  },
  strpbrk(p, set) {
    const k = [...this.cs(need(p))].findIndex((c) => set.includes(c));
    return k < 0 ? null : this.move(p, k);
  },
  strspn(s, set) {
    let k = 0;
    while (k < s.length && set.includes(s[k])) k++;
    return k;
  },
  strcspn(s, set) {
    let k = 0;
    while (k < s.length && !set.includes(s[k])) k++;
    return k;
  },
  /** store: a pointer to the place where strtok_r() remembers how far it is. */
  strtok(p, set, store) {
    const at = p ?? (store ? store.a[store.i] : this.tok);
    const keep = (x) => {
      if (store) store.a[store.i] = x;
      else this.tok = x;
    };
    if (!at) return null;
    const s = this.cs(at);
    const from = this.strspn(s, set);
    if (from >= s.length) {
      keep(null);
      return null;
    }
    const to = from + this.strcspn(s.slice(from), set);
    if (to < s.length) {
      at.a[at.i + to] = 0;
      keep(this.move(at, to + 1));
    } else keep(null);
    return this.move(at, from);
  },
  strdup(s) {
    return this.lit(s);
  },
  strcase(p, up) {
    return this.puts(p, up ? this.cs(p).toUpperCase() : this.cs(p).toLowerCase());
  },
  strrev(p) {
    return this.puts(p, reverse(this.cs(p)));
  },

  // ---------- printf() and friends

  va(kinds, vals) {
    return new VarArgs(kinds, vals, this.wide);
  },
  format(text, args) {
    return format(text, args, this.wide);
  },
  sprintf(p, max, text, args) {
    const s = format(text, args, this.wide);
    if (p !== null) this.puts(p, s, max);
    return s.length;
  },
  /** va_arg() for a pointer */
  vaPtr(args) {
    const x = args.thing() ?? null;
    return typeof x === 'string' ? this.lit(x) : x;
  },
  sscanf(s, text, ptrs) {
    let at = 0;
    let done = 0;
    let k = 0;
    const space = () => {
      while (at < s.length && IS.space(s.charCodeAt(at))) at++;
    };
    const re = /%(\*)?(\d+)?(hh|h|ll|l|L|z)?(\[\^?\]?[^\]]*\]|[a-zA-Z%])|(\s+)|([^%\s])/g;
    for (let m; (m = re.exec(text)); ) {
      const [, skip, width, len, conv, blank, other] = m;
      if (blank) {
        space();
        continue;
      }
      if (other || conv === '%') {
        if (conv) space();
        if (s[at] !== (other ?? '%')) return at >= s.length && !done ? -1 : done;
        at++;
        continue;
      }
      if (conv === 'n') {
        ptrs[k].a[ptrs[k++].i] = at;
        continue;
      }
      if (conv !== 'c' && conv[0] !== '[') space();
      if (at >= s.length) return done || -1;
      const rest = s.slice(at, width ? at + +width : undefined);
      let v;
      let used = 0;
      if (conv === 'c') {
        used = width ? +width : 1;
        v = rest.slice(0, used);
      } else if (conv === 's') {
        v = /^\S+/.exec(rest)?.[0];
        used = v?.length ?? 0;
      } else if (conv[0] === '[') {
        const not = conv[1] === '^';
        const set = conv.slice(not ? 2 : 1, -1).replace(/(.)-(.)/g, (all, a, b) => { let r = ''; for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) r += String.fromCharCode(c); return r; });
        while (used < rest.length && set.includes(rest[used]) !== not) used++;
        v = rest.slice(0, used);
      } else if ('feg'.includes(conv.toLowerCase())) {
        const r = this.wide ? parseDouble(rest) : { end: 0 }; // the Uno's sscanf can't read decimals
        used = r.end;
        v = r.v;
      } else {
        const r = parseLong(rest, { x: 16, X: 16, o: 8, i: 0, p: 16 }[conv] ?? 10);
        used = r.end;
        v = Number(len === 'll' ? r.v : BigInt.asIntN(32, r.v));
      }
      if (!used) return done;
      at += used;
      if (skip) continue;
      const p = need(ptrs[k++] ?? null);
      if (conv === 'c') for (let j = 0; j < v.length; j++) p.a[p.i + j] = v.charCodeAt(j);
      else if (typeof v === 'string') this.puts(p, v);
      else p.a[p.i] = v;
      done++;
    }
    return done;
  },

  // ---------- numbers and text

  int(v, base, bits) {
    return printInt(v, base, bits, this.wide);
  },
  flt(v, digits) {
    return printFloat(v, digits, this.wide);
  },
  itos,
  ftoa(v, digits) {
    return dtostrf(v, digits + 2, digits, this.wide);
  },
  dtostrf(v, width, prec, p) {
    return this.puts(p, dtostrf(v, width, prec, this.wide));
  },
  toLong(s, bits = 32) {
    const { v } = parseLong(s);
    return Number(this.wide ? clamp(v, -(2n ** BigInt(bits - 1)), 2n ** BigInt(bits - 1) - 1n) : BigInt.asIntN(bits, v));
  },
  toDouble(s) {
    const { v } = parseDouble(s);
    return this.wide ? v : f32(v);
  },
  strtol(p, end, base, unsigned) {
    const r = parseLong(this.cs(need(p)), base);
    if (end !== null) end.a[end.i] = this.move(p, r.end);
    return Number(unsigned ? clamp(r.v < 0n ? BigInt.asUintN(32, r.v) : r.v, 0n, 4294967295n) : clamp(r.v, -2147483648n, 2147483647n));
  },
  strtod(p, end) {
    const r = parseDouble(this.cs(need(p)));
    if (end !== null) end.a[end.i] = this.move(p, r.end);
    return this.wide ? r.v : f32(r.v);
  },

  // ---------- String

  charAt(s, i) {
    if (i < 0 || i >= s.length) return 0;
    const c = s.charCodeAt(i) & 255;
    return c > 127 && !this.wide ? c - 256 : c;
  },
  setCharAt(s, i, c) {
    return i < 0 || i >= s.length ? s : s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1);
  },
  substring(s, a, b = s.length) {
    if (a > b) [a, b] = [b, a];
    return s.slice(a, Math.min(s.length, b));
  },
  remove(s, i, n = s.length) {
    return i >= s.length || n <= 0 ? s : s.slice(0, i) + s.slice(i + n);
  },
  replaceAll: (s, a, b) => (a.length ? s.replaceAll(a, () => b) : s),
  trim: (s) => s.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, ''),
  indexOf: (s, x, from = 0) => (from >= s.length ? -1 : s.indexOf(x, from)),
  lastIndexOf: (s, x, from = s.length) => (x.length && s.length >= x.length ? s.lastIndexOf(x, from) : -1),
  startsWith: (s, x, at = 0) => at <= s.length - x.length && s.startsWith(x, at),
};
