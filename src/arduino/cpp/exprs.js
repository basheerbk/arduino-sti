// Expressions → JavaScript. A result r is { c, t, … }:
//   c      JavaScript code, safe to put anywhere in a larger expression
//   t      its C++ type (never a reference)
//   cv     its value, when that is known now       zero  a literal 0, which can become a null pointer
//   text   JavaScript code for the text of a char*, when it is known as text
//   lv     it names a variable, so place() works    tmp   a new object that nobody else holds
//
// How C++ values live in JavaScript: numbers are numbers and String is a JavaScript string with
// one character per byte. An array is a typed array (or a plain array for text and pointers).
// A pointer is a Ptr { a, i }: the array (or object) it points into, and where. A struct or class
// is a JavaScript object, and a pointer or reference to it is that same object.
import { errAt } from './errors.js';
import {
  T, arr, ptr, fnT, constOf, plain, target, nk, isFloatKind, isNum, isInt, isCls, isObj, isPtr, isWhole, isCharPtr, isCharArr, isText,
  range, intT, uintT, promote, common, wrapInt, wrapConst, arrayOf, layout, typeName, typeKey, same,
} from './types.js';

export const VOID = T('void');
export const BOOL = T('bool');
export const CHAR = T('char');
export const STRING = T('String');
export const CSTR = ptr(constOf(CHAR));
const NULL = { c: 'null', t: T('null'), zero: true };

const CMP = { '==': '===', '!=': '!==', '<': '<', '>': '>', '<=': '<=', '>=': '>=' };

/** Evaluating it twice does no harm. */
export function isPure(e) {
  switch (e.k) {
    case 'num': case 'char': case 'str': case 'bool': case 'id': case 'this': case 'null': case 'sizeof': return true;
    case 'bin': return isPure(e.a) && isPure(e.b);
    case 'un': case 'cast': case 'deref': case 'addr': return isPure(e.a);
    case 'index': return isPure(e.a) && isPure(e.i);
    case 'member': return isPure(e.obj);
  }
  return false;
}

/** A constant as code. */
export function lit(v, t) {
  const k = nk(t);
  if (k === 'bool') return { c: v ? 'true' : 'false', t, cv: v ? 1 : 0 };
  const n = Number(wrapConst(v, k));
  return { c: n < 0 || Object.is(n, -0) ? `(${Object.is(n, -0) ? '-0' : n})` : String(n), t, cv: n };
}

function foldBin(op, a, b, k) {
  const big = k === 'i64' || k === 'u64';
  const f = isFloatKind(k);
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return f ? a * b : big ? Number(BigInt(a) * BigInt(b)) : Math.imul(a, b);
    case '/': return f ? a / b : b ? Math.trunc(a / b) : undefined;
    case '%': return f || !b ? undefined : a % b;
    case '&': return f ? undefined : big ? Number(BigInt(a) & BigInt(b)) : a & b;
    case '|': return f ? undefined : big ? Number(BigInt(a) | BigInt(b)) : a | b;
    case '^': return f ? undefined : big ? Number(BigInt(a) ^ BigInt(b)) : a ^ b;
  }
  return undefined;
}
const foldCmp = (op, a, b) => (op === '==' ? a === b : op === '!=' ? a !== b : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b);

/** Number code of kind a → kind b. */
export function convNum(c, a, b) {
  if (a === b) return c;
  if (b === 'bool') return isFloatKind(a) ? `(${c}!==0)` : `!!(${c})`;
  if (a === 'bool') return `(+${c})`;
  if (b === 'd') return c;
  if (b === 'f') return a === 'd' || range(a)[1] > 16777216 ? `Math.fround(${c})` : c;
  if (!isFloatKind(a)) {
    const [x, y] = range(a);
    const [lo, hi] = range(b);
    if (x >= lo && y <= hi) return c;
  }
  return wrapInt(c, b);
}

/** The pointer to the first element of an array. An object is its own pointer. */
const startOf = (c, t) => (t.k === 'arr' && isWhole(t.of) ? `$.first(${c})` : `$.p(${c})`);

export class ExprGen {
  err(msg, node) {
    return errAt(msg, node?.at ?? node);
  }
  temp() {
    const c = this.ctx;
    const t = `$t${c.temps++}`;
    c.maxTemps = Math.max(c.maxTemps, c.temps);
    return t;
  }
  /** Code that is going to be used twice → [what to do first, what to use]. */
  hold(c, pure) {
    if (pure) return ['', c];
    const t = this.temp();
    return [`${t} = ${c}, `, t];
  }

  // ---------- values

  expr(e, stmt = false) {
    switch (e.k) {
      case 'num': return this.number(e);
      case 'char': return lit(e.v, CHAR);
      case 'bool': return lit(e.v ? 1 : 0, BOOL);
      case 'str': return this.literal(e.v);
      case 'null': return NULL;
      case 'this': return this.self(e);
      case 'id': return this.ident(e);
      case 'assign': return this.assign(e);
      case 'pre': case 'post': return this.incdec(e, stmt);
      case 'comma': {
        const a = this.expr(e.a, true);
        const b = this.expr(e.b, stmt);
        return { c: `(${a.c}, ${b.c})`, t: b.t, tmp: b.tmp };
      }
      case 'cond': return this.conditional(e);
      case 'bin': return this.binary(e.op, this.expr(e.a), this.expr(e.b), e);
      case 'un': return this.unary(e);
      case 'addr': return this.address(e);
      case 'deref': case 'index': case 'member': return this.read(this.place(e));
      case 'cast': return this.castNode(e);
      case 'make': return this.make(e);
      case 'sizeof': return this.sizeOf(e);
      case 'call': return this.callValue(e, stmt);
      case 'new': return this.newValue(e);
      case 'delete': return this.deleteValue(e);
      case 'lambda': return this.lambda(e);
      case 'initlist': throw this.err('a { … } list can only give a variable its first value', e);
    }
    throw this.err('unsupported expression', e);
  }
  read(p) {
    if (p.r) return p.r;
    return { c: p.pre ? `(${p.pre}${p.c})` : p.c, t: p.t, lv: !p.tmp, tmp: p.tmp, get ptr() { return undefined; } };
  }

  number(e) {
    if (e.float) return lit(e.v, T(target.wide && !e.suf.includes('f') ? 'd' : 'f'));
    const { v } = e;
    const u = e.suf.includes('u');
    const ll = e.suf.includes('ll');
    const l = e.suf.includes('l');
    if (v > 2 ** 64) throw this.err('integer constant is too large', e);
    let k;
    if (ll) k = u || v >= 2 ** 63 ? 'u64' : 'i64';
    else if (!target.wide && !l && !u && v <= 32767) k = 'i16';
    else if (!target.wide && !l && (u || e.hex) && v <= 65535) k = 'u16';
    else if (!u && v <= 2147483647) k = 'i32';
    else if (v <= 4294967295) k = 'u32';
    else k = u || v >= 2 ** 63 ? 'u64' : 'i64';
    return { ...lit(v, T(k)), zero: v === 0 };
  }

  /** A text in quotes. It only takes a place in memory when something needs its address. */
  literal(v) {
    const g = this;
    if (!this.flash) this.here.texts.add(v);
    return {
      t: arr(constOf(CHAR), v.length + 1),
      text: JSON.stringify(v),
      lit: v,
      get ptr() { return g.pooled(v); },
      get c() { return `${g.pooled(v)}.a`; },
    };
  }

  /** An array used as a value turns into a pointer to its first element. */
  decay(r) {
    if (r.t.k !== 'arr') return r;
    const t = ptr(r.t.of);
    return { t, text: r.text, lit: r.lit, from: r.t, get c() { return r.ptr ?? startOf(r.c, r.t); } };
  }
  /** The text of a String, char* or char array, as code for a JavaScript string. */
  textOf(r, node) {
    if (r.t.k === 'String') return r.c;
    if (r.text !== undefined) return r.text;
    if (isCharPtr(r.t) || isCharArr(r.t)) return `$.cs(${r.c})`;
    if (r.t.k === 'null' || r.zero) return '""';
    throw this.err(`expected text here, not a '${typeName(r.t)}'`, node);
  }
  num(r, k) {
    return r.cv !== undefined ? lit(r.cv, T(k)).c : convNum(r.c, nk(r.t), k);
  }
  needNum(r, node, op) {
    if (isNum(r.t) && !(r.t.k === 'enum' && r.t.d.scoped)) return;
    if (r.t.k === 'enum') throw this.err(`'${typeName(r.t)}' is an enum class, so convert it first: (int)value`, node);
    const what = r.t.k === 'arr' ? 'an array' : r.t.k === 'fn' ? 'a function — call it with ()' : typeName(r.t);
    if (r.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', node);
    throw this.err(`invalid operand to '${op}' (${what})${r.t.k === 'String' ? ' — String only supports +, ==, !=, <, >' : ''}`, node);
  }

  /** JavaScript code that is true or false for a condition. */
  truth(r, node) {
    if (r.cv !== undefined) return r.cv ? 'true' : 'false';
    const k = nk(r.t);
    if (k === 'bool') return r.c;
    if (k) {
      if (r.t.d?.scoped) throw this.err(`could not convert '${typeName(r.t)}' to bool`, node);
      return isFloatKind(k) ? `(${r.c}!==0)` : `!!(${r.c})`;
    }
    if (r.t.k === 'null') return 'false';
    if (r.t.k === 'arr') return 'true';
    if (r.t.k === 'ptr' || r.t.k === 'fn') return `(${r.c}!==null)`;
    if (r.t.k === 'String') return `(${r.c}, true)`; // it asks whether the String is valid, not whether it has text
    if (isCls(r.t)) {
      const v = this.userConvert(r, BOOL, node);
      if (v) return this.truth(v, node);
    }
    if (isObj(r.t)) {
      const how = this.objTruth(r);
      if (how) return how;
    }
    if (r.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', node);
    throw this.err(`could not convert '${typeName(r.t)}' to bool`, node);
  }
  cond(e) {
    const r = this.expr(e);
    return this.truth(r, e);
  }

  conditional(e) {
    const cr = this.expr(e.c);
    const c = this.truth(cr, e.c);
    let a = this.expr(e.a);
    let b = this.expr(e.b);
    if (cr.cv !== undefined && a.cv !== undefined && b.cv !== undefined && isNum(a.t) && isNum(b.t)) {
      return lit(cr.cv ? a.cv : b.cv, same(a.t, b.t) ? a.t : T(common(nk(a.t), nk(b.t))));
    }
    const pick = (x, y) => `(${c} ? ${x} : ${y})`;
    if (isWhole(a.t) && isWhole(b.t) && (same(a.t, b.t) || this.isBase(a.t, b.t) || this.isBase(b.t, a.t))) {
      return { c: pick(a.c, b.c), t: this.isBase(b.t, a.t) ? b.t : a.t, tmp: a.tmp && b.tmp, lv: !a.tmp && !b.tmp };
    }
    let t;
    if (a.t.k === 'String' || b.t.k === 'String') t = STRING;
    else if (isNum(a.t) && isNum(b.t)) t = same(a.t, b.t) ? plain(a.t) : T(common(nk(a.t), nk(b.t)));
    else if (a.t.k === 'void' && b.t.k === 'void') return { c: pick(a.c, b.c), t: VOID };
    else {
      a = this.decay(a);
      b = this.decay(b);
      if (a.text !== undefined && b.text !== undefined && isCharPtr(a.t) && isCharPtr(b.t)) {
        return { t: CSTR, text: pick(a.text, b.text), get c() { return pick(a.c, b.c); } };
      }
      const ptrLike = (r) => r.t.k === 'ptr' || r.t.k === 'fn' || r.t.k === 'null' || r.zero;
      if (ptrLike(a) && ptrLike(b)) t = a.t.k === 'null' || a.zero ? b.t : a.t;
      else if (isCls(a.t) || isCls(b.t)) t = isCls(a.t) ? a.t : b.t;
      else throw this.err(`operands to ?: have different types '${typeName(a.t)}' and '${typeName(b.t)}'`, e);
    }
    return { c: pick(this.convert(a, t, e.a), this.convert(b, t, e.b)), t, tmp: isCls(t) };
  }

  unary(e) {
    const a = this.expr(e.a);
    if (isCls(a.t)) {
      const r = this.operator(`operator${e.op}`, a, [], [e.a], e);
      if (r) return r;
    }
    if (e.op === '!') return a.cv !== undefined ? lit(!a.cv, BOOL) : { c: `!${this.paren(this.truth(a, e))}`, t: BOOL };
    this.needNum(a, e, e.op);
    const p = promote(nk(a.t));
    const c = this.num(a, p);
    if (e.op === '~' && isFloatKind(p)) throw this.err(`wrong type argument to bit-complement (it's a float)`, e);
    if (a.cv !== undefined) {
      const v = lit(a.cv, T(p)).cv;
      return lit(e.op === '-' ? -v : e.op === '+' ? v : p === 'i64' || p === 'u64' ? Number(~BigInt(v)) : ~v, T(p));
    }
    if (e.op === '+') return { c, t: T(p) };
    if (e.op === '-') return { c: isFloatKind(p) ? `(-${c})` : wrapInt(`-${c}`, p), t: T(p) };
    return { c: p === 'i64' || p === 'u64' ? `$.${p}(-1-${c})` : wrapInt(`~${c}`, p), t: T(p) };
  }
  paren(c) {
    return /^[\w$.]+$/.test(c) || (c.startsWith('(') && c.endsWith(')')) ? `(${c})` : `(${c})`;
  }

  binary(op, A, B, node) {
    if (isCls(A.t) || isCls(B.t) || isObj(A.t) || isObj(B.t)) {
      const r = this.operator(`operator${op}`, A, [B], [node.a, node.b], node);
      if (r) return r;
    }
    if (op === '&&' || op === '||') {
      const a = this.truth(A, node.a ?? node);
      const b = this.truth(B, node.b ?? node);
      if (A.cv !== undefined && B.cv !== undefined) return lit(op === '&&' ? A.cv && B.cv : A.cv || B.cv, BOOL);
      return { c: `(${a} ${op} ${b})`, t: BOOL };
    }
    if (A.t.k === 'String' || B.t.k === 'String') return this.stringOp(op, A, B, node);
    if (A.t.k === 'void' || B.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', node);
    const ptrLike = (r) => r.t.k === 'ptr' || r.t.k === 'arr' || r.t.k === 'null' || r.t.k === 'fn';
    if (ptrLike(A) || ptrLike(B)) return this.pointerOp(op, this.decay(A), this.decay(B), node);
    if (A.t.k === 'enum' && B.t.k === 'enum' && A.t.d === B.t.d && op in CMP) {
      return A.cv !== undefined && B.cv !== undefined ? lit(foldCmp(op, A.cv, B.cv), BOOL) : { c: `(${A.c}${CMP[op]}${B.c})`, t: BOOL };
    }
    this.needNum(A, node, op);
    this.needNum(B, node, op);
    const ka = nk(A.t);
    const kb = nk(B.t);
    const known = A.cv !== undefined && B.cv !== undefined;
    if (op === '<<' || op === '>>') {
      const p = promote(ka);
      if (isFloatKind(p) || isFloatKind(kb)) throw this.err(`invalid operands of type float to '${op}'`, node);
      const a = this.num(A, p);
      const b = this.num(B, promote(kb));
      if (known && B.cv >= 0) {
        const v = lit(A.cv, T(p)).cv;
        const big = op === '<<' ? BigInt(v) << BigInt(B.cv) : BigInt(v) >> BigInt(B.cv);
        return lit(Number(BigInt.asIntN(p === 'i64' ? 64 : p === 'u64' ? 65 : 33, big)), T(p));
      }
      if (p === 'i64' || p === 'u64') return { c: `$.${p}(${op === '<<' ? `${a}*2**${b}` : `Math.floor(${a}/2**${b})`})`, t: T(p) };
      if (op === '>>') return { c: p === 'u16' || p === 'u32' ? `(${a}>>>${b})` : `(${a}>>${b})`, t: T(p) };
      return { c: wrapInt(`${a}<<${b}`, p), t: T(p) };
    }
    const k = common(ka, kb);
    const f = isFloatKind(k);
    if (f && '%&|^'.includes(op)) throw this.err(`invalid operands of type float to binary '${op}'${op === '%' ? ' — use fmod()' : ''}`, node);
    if (!f && (op === '/' || op === '%') && B.cv === 0) throw this.err('division by zero', node);
    if (known) {
      const x = lit(A.cv, T(k)).cv;
      const y = lit(B.cv, T(k)).cv;
      if (op in CMP) return lit(foldCmp(op, x, y), BOOL);
      const v = foldBin(op, x, y, k);
      if (v !== undefined) return lit(v, T(k));
    }
    const a = this.num(A, k);
    const b = this.num(B, k);
    if (op in CMP) return { c: `(${a}${CMP[op]}${b})`, t: BOOL };
    const t = T(k);
    if (k === 'f') return { c: `Math.fround(${a}${op}${b})`, t };
    if (k === 'd') return { c: `(${a}${op}${b})`, t };
    if (k === 'i64' || k === 'u64') {
      if ('&|^'.includes(op)) return { c: `$.${k}($.bits64('${op}',${a},${b}))`, t };
      return { c: `$.${k}(${a}${op}${b})`, t };
    }
    if (op === '*' && (k === 'i32' || k === 'u32')) return { c: wrapInt(`Math.imul(${a},${b})`, k), t };
    return { c: wrapInt(`${a}${op}${b}`, k), t };
  }

  /** Any value as text, for joining Strings. */
  strOf(r, node) {
    if (isText(r.t) || r.text !== undefined) return this.textOf(r, node);
    if (isNum(r.t) && !r.t.d?.scoped) return this.numberText(r);
    if (isObj(r.t)) {
      const s = this.objText(r);
      if (s) return s;
    }
    throw this.err(`cannot add '${typeName(r.t)}' to a String`, node);
  }
  /** What String(number) gives. */
  numberText(r, arg) {
    const k = nk(r.t);
    if (k === 'char') return `String.fromCharCode(${r.c}&255)`;
    if (isFloatKind(k)) return `$.ftoa(${r.c}, ${arg ?? 2})`;
    if (k === 'bool') return `$.itos(+${r.c}, ${arg ?? 10}, 16)`;
    if (arg === undefined || arg === '10') return `String(${r.c})`;
    return `$.itos(${r.c}, ${arg}, ${k === 'i64' || k === 'u64' ? 64 : target.wide || k === 'i32' || k === 'u32' ? 32 : 16})`;
  }

  stringOp(op, A, B, node) {
    if (op === '+') return { c: `$.join(${this.strOf(A, node)}, ${this.strOf(B, node)})`, t: STRING };
    const A2 = A.t.k === 'String' ? A : this.decay(A);
    const B2 = B.t.k === 'String' ? B : this.decay(B);
    if (op in CMP) {
      for (const r of [A2, B2]) {
        if (isText(r.t)) continue;
        if (r.t.k === 'char') throw this.err(`a String can't be compared with one character in single quotes — use double quotes: "a"`, node);
        throw this.err(`cannot compare a String with '${typeName(r.t)}'${isNum(r.t) ? ' — use .toInt() or String(number)' : ''}`, node);
      }
      return { c: `(${this.textOf(A2, node)} ${CMP[op]} ${this.textOf(B2, node)})`, t: BOOL };
    }
    throw this.err(`invalid operands of types '${typeName(A.t)}' and '${typeName(B.t)}' to binary '${op}'`, node);
  }

  pointerOp(op, A, B, node) {
    const bad = () => this.err(`invalid operands of types '${typeName(A.t)}' and '${typeName(B.t)}' to binary '${op}'`, node);
    const text = (r) => isCharPtr(r.t);
    if (op === '+' || op === '-') {
      if (text(A) && text(B) && op === '+') throw this.err(`invalid operands to '+': two text strings can't be added in C++ — use String("...") + "..."`, node);
      if (op === '+' && ((A.lit !== undefined && isNum(B.t)) || (B.lit !== undefined && isNum(A.t)))) {
        throw this.err(`'"text" + number' doesn't join text in C++ — use String("text") + number`, node);
      }
      if (op === '-' && isPtr(A.t) && isPtr(B.t)) {
        if (!same(A.t, B.t)) throw bad();
        return { c: `$.${isWhole(A.t.to) ? 'osub' : 'sub'}(${A.c}, ${B.c})`, t: intT() };
      }
      if (isPtr(B.t) && op === '+' && !isPtr(A.t)) [A, B] = [B, A];
      if (!isPtr(A.t) || !isInt(B.t) || B.t.d?.scoped) throw bad();
      return this.move(A, op === '-' ? `-${this.num(B, promote(nk(B.t)))}` : this.num(B, promote(nk(B.t))), node);
    }
    if (op in CMP) {
      if ((A.lit !== undefined && isPtr(B.t)) || (B.lit !== undefined && isPtr(A.t))) {
        throw this.err(`${CMP[op] === op ? 'this compares addresses, not text' : `'${op}' compares the addresses of two texts, not what they say`} — use strcmp(a, "text") == 0, or a String`, node);
      }
      if ((isPtr(A.t) || A.t.k === 'arr') && isNum(B.t) && !B.zero) {
        throw this.err(`cannot compare '${typeName(A.t)}' with '${typeName(B.t)}'${text(A) && B.t.k === 'char' ? ' — did you mean *text or text[0]?' : ''}`, node);
      }
      if (isNum(A.t) && !A.zero) {
        throw this.err(`cannot compare '${typeName(A.t)}' with '${typeName(B.t)}'${text(B) && A.t.k === 'char' ? ` — one character goes in single quotes: 'a'` : ''}`, node);
      }
      const isNull = (r) => r.t.k === 'null' || r.zero;
      if (isNull(A) || isNull(B)) {
        if (op !== '==' && op !== '!=') throw bad();
        if (isNull(A) && isNull(B)) return lit(op === '==', BOOL);
        return { c: `(${isNull(A) ? B.c : A.c}${CMP[op]}null)`, t: BOOL };
      }
      if (A.t.k === 'fn' || B.t.k === 'fn') {
        if (A.t.k !== B.t.k) throw bad();
        return { c: `(${A.c}${CMP[op]}${B.c})`, t: BOOL };
      }
      if (!same(A.t, B.t) && A.t.to.k !== 'void' && B.t.to.k !== 'void' && !this.isBase(A.t.to, B.t.to) && !this.isBase(B.t.to, A.t.to)) {
        throw this.err(`comparison between different pointer types '${typeName(A.t)}' and '${typeName(B.t)}'`, node);
      }
      if (op === '==' || op === '!=') {
        const eq = isWhole(A.t.to) && isWhole(B.t.to) ? `(${A.c}===${B.c})` : `$.same(${A.c}, ${B.c})`;
        return { c: op === '==' ? eq : `!${eq}`, t: BOOL };
      }
      return { c: `($.${isWhole(A.t.to) ? 'osub' : 'sub'}(${A.c}, ${B.c})${op}0)`, t: BOOL };
    }
    throw bad();
  }
  /** Pointer + n elements. */
  move(r, n, node) {
    if (r.t.to.k === 'void') throw this.err(`a void* can't be moved along — cast it to a type first, for example (byte*)p`, node);
    if (r.t.to.k === 'fn') throw this.err('pointer arithmetic on a function', node);
    return { c: `$.${isWhole(r.t.to) ? 'omove' : 'move'}(${r.c}, ${n})`, t: r.t };
  }

  // ---------- places: { pre, c, t, set(v), ptr(), ro } where a value lives

  /** twice: the place is read and then written, so parts with side effects go into temporaries. */
  place(e, twice = false) {
    switch (e.k) {
      case 'id': return this.idPlace(e);
      case 'index': return this.indexPlace(e, twice);
      case 'member': return this.memberPlace(e, twice);
      case 'deref': return this.derefPlace(this.expr(e.a), isPure(e.a), e);
      case 'this': break;
      case 'call': {
        const r = this.call(e);
        if (r.t.k === 'ref') return this.derefPlace({ c: r.c, t: ptr(r.t.to) }, false, e);
        return this.value(r);
      }
      case 'assign': case 'pre': {
        const r = this.expr(e);
        if (isWhole(r.t)) return this.value(r);
        const p = this.place(e.a, twice);
        return { ...p, pre: `${r.c}, ${p.pre}` };
      }
      case 'comma': {
        const p = this.place(e.b, twice);
        return { ...p, pre: `${this.expr(e.a, true).c}, ${p.pre}` };
      }
      case 'cond': {
        const r = this.expr(e);
        if (isWhole(r.t)) return this.value(r);
        if (!r.lv && !(this.isPlace(e.a) && this.isPlace(e.b))) break;
        const a = this.place(e.a);
        const b = this.place(e.b);
        if (!same(a.t, b.t)) break;
        return this.derefPlace({ c: `(${this.cond(e.c)} ? (${a.pre}${a.ptr()}) : (${b.pre}${b.ptr()}))`, t: ptr(a.t) }, false, e);
      }
      case 'cast': {
        const t = this.ty(e.t);
        if (t.k !== 'ref') break;
        return this.derefPlace(this.cast(this.address({ k: 'addr', a: e.a, at: e.at }), ptr(t.to), e), false, e);
      }
    }
    const r = this.expr(e);
    if (isWhole(r.t)) return this.value(r);
    return { pre: '', c: r.c, t: r.t, r, ro: 'lvalue required: this is a value, not a variable that can be changed' };
  }
  value(r) {
    return { pre: '', c: r.c, t: r.t, tmp: r.tmp, r, ro: isWhole(r.t) ? undefined : 'this is a value, not a variable that can be changed', set: (v) => `${r.c}.$set(${v})`, ptr: () => r.c };
  }
  isPlace(e) {
    return ['id', 'index', 'member', 'deref'].includes(e.k);
  }
  writable(p, node, name) {
    if (p.ro) throw this.err(p.ro, node);
    if (p.t.c) throw this.err(name ? `assignment of read-only variable '${name}'` : 'assignment of read-only location (it is const)', node);
  }

  idPlace(e) {
    const s = this.find(e);
    if (!s) {
      const v = e.q || this.funcs.has(e.name) ? null : this.env.value(e.name);
      if (v?.reg) {
        this.dyn = true;
        return this.symPlace(v, e);
      }
      const r = this.ident(e); // says what is wrong
      return { pre: '', c: r.c, t: r.t, r, ro: `'${e.name}' is not a variable` };
    }
    if (s.field) return this.fieldPlace(this.selfObject(e), s.field, e);
    return this.symPlace(this.use(s, e), e);
  }
  symPlace(s, e) {
    const { js } = s;
    const t = s.t;
    if (s.cv !== undefined) {
      return { pre: '', c: lit(s.cv, t).c, t, r: { ...lit(s.cv, t), lv: true }, ro: `assignment of read-only variable '${e.name}'`, ptr: () => `$.p(${this.box(lit(s.cv, t).c, t)})` };
    }
    if (s.reg) return { pre: '', c: `$.reg('${s.reg}')`, set: (v) => `$.setReg('${s.reg}', ${v})`, t, ptr: () => { throw this.err(`the address of ${e.name} can't be used in the simulator`, e); } };
    if (t.k === 'arr') return { pre: '', c: js, t, ro: `invalid array assignment to '${e.name}'`, ptr: () => js };
    if (isWhole(t)) return { pre: '', c: js, t, set: (v) => (isObj(t) ? `${js} = ${v}` : `${js}.$set(${v})`), ptr: () => js };
    if (s.ref) return { pre: '', c: `${js}.a[${js}.i]`, set: (v) => `${js}.a[${js}.i] = ${v}`, t, ptr: () => js };
    if (s.box) return { pre: '', c: `${js}[0]`, set: (v) => `${js}[0] = ${v}`, t, ptr: () => `$.p(${js})` };
    return {
      pre: '', c: js, set: (v) => `${js} = ${v}`, t,
      ptr: () => {
        // its address is needed: make it live in an array, and translate the sketch again
        this.boxed.add(s.node);
        this.again = true;
        return `$.p(${js})`;
      },
    };
  }
  /** A value in an array of its own, so that a pointer can reach it. */
  box(c, t) {
    const ctor = arrayOf(nk(t));
    return ctor ? `${ctor}.of(${c})` : `[${c}]`;
  }

  /** Field f of object o ({ pre, c, t }). */
  fieldPlace(o, f, e) {
    let t = f.t;
    if (o.t.c && !f.mutable && !f.ref) t = constOf(t);
    const c = `${o.c}.${f.js}`;
    const pre = o.pre ?? '';
    const ro = o.t.c && !f.mutable && !f.ref ? `assignment of member '${f.owner.name}::${f.name}' in read-only object` : undefined;
    if (f.ref) return { pre, c: `${c}.a[${c}.i]`, set: (v) => `${c}.a[${c}.i] = ${v}`, t, ptr: () => c };
    if (t.k === 'arr') return { pre, c, t, ro: `invalid array assignment to '${f.name}'`, ptr: () => c };
    if (isWhole(t)) return { pre, c, t, ro, set: (v) => (isObj(t) ? `${c} = ${v}` : `${c}.$set(${v})`), ptr: () => c };
    if (f.bits !== undefined) {
      const signed = range(nk(t))[0] < 0;
      const cut = (v) => (signed ? `((${v})<<${32 - f.bits}>>${32 - f.bits})` : f.bits >= 32 ? v : `((${v})&${2 ** f.bits - 1})`);
      return { pre, c, t, ro, set: (v) => `${c} = ${cut(v)}`, ptr: () => { throw this.err(`cannot take the address of bit-field '${f.name}'`, e); } };
    }
    return { pre, c, t, ro, owner: o.t.d, set: (v) => `${c} = ${v}`, ptr: () => `$.p(${o.c}, '${f.js}')` };
  }

  /** What stands before . or -> : { c, t } of an object, String or library object. */
  objectOf(e) {
    let r = this.expr(e.obj);
    if (!e.arrow) {
      if (isPtr(r.t) && (isWhole(r.t.to) || r.t.to.k === 'String')) throw this.err(`request for member '${e.name}' in a pointer of type '${typeName(r.t)}' — use '->' instead of '.'`, e);
      return r;
    }
    let pure = isPure(e.obj);
    for (let i = 0; isWhole(r.t) && i < 5; i++) {
      const o = this.operator('operator->', r, [], [e.obj], e);
      if (!o) throw this.err(`base operand of '->' has non-pointer type '${typeName(r.t)}' — use '.' instead of '->'`, e);
      r = o;
      pure = false;
    }
    r = this.decay(r);
    if (!isPtr(r.t)) throw this.err(`base operand of '->' has non-pointer type '${typeName(r.t)}'${r.t.k === 'String' ? ` — use '.' instead of '->'` : ''}`, e);
    return this.read(this.derefPlace(r, pure, e));
  }
  memberPlace(e, twice) {
    const r = this.objectOf(e);
    if (!isCls(r.t)) {
      if (isObj(r.t)) {
        const f = this.objField(r, e);
        if (f) return f;
        throw this.err(`'${typeName(r.t)}' has no member named '${e.name}'${this.objMethod(r.t, e.name) ? ` — call it with ${e.name}()` : ''}`, e);
      }
      if (r.t.k === 'String') throw this.err(`'${e.name}' is a function of String — call it with ${e.name}()`, e);
      throw this.err(`request for member '${e.name}' in something that is not an object (${typeName(r.t)})`, e);
    }
    const m = this.member(r.t.d, e.name, e);
    if (!m) throw this.err(`'${typeName(plain(r.t))}' has no member named '${e.name}'${this.didYouMean(e.name, this.memberNames(r.t.d))}`, e);
    if (m.field) {
      const [pre, c] = this.hold(r.c, !twice || isPure(e.obj));
      return this.fieldPlace({ pre, c, t: r.t }, m.field, e);
    }
    if (m.sym) return this.symPlace(m.sym, e);
    throw this.err(`'${e.name}' is a function — call it with ${e.name}()`, e);
  }

  indexPlace(e, twice) {
    const b = this.expr(e.a);
    if (isCls(b.t)) {
      const r = this.operator('operator[]', b, [this.expr(e.i)], [e.a, e.i], e, true);
      if (!r) throw this.err(`no match for 'operator[]' on '${typeName(b.t)}'`, e);
      return r.t.k === 'ref' ? this.derefPlace({ c: r.c, t: ptr(r.t.to) }, false, e) : this.value(r);
    }
    if (isObj(b.t)) {
      const p = this.objIndex(b, e);
      if (p) return p;
      throw this.err(`'${typeName(b.t)}' can't be used with [ ]`, e);
    }
    const i = this.expr(e.i);
    if (isPtr(i.t) || i.t.k === 'arr') if (isInt(b.t)) return this.indexPlace({ ...e, a: e.i, i: e.a }, twice);
    if (!isInt(i.t) || i.t.d?.scoped) throw this.err(`array subscript is not an integer (it's ${typeName(i.t)})`, e.i);
    const ic = this.num(i, promote(nk(i.t)));
    if (b.t.k === 'String') {
      if (!b.lv) return { pre: '', c: `$.charAt(${b.c}, ${ic})`, t: CHAR, ro: 'this text is a value, not a variable that can be changed' };
      const lv = this.place(e.a, true);
      const [pi, n] = this.hold(ic, !twice || isPure(e.i));
      return {
        pre: lv.pre + pi, c: `$.charAt(${lv.c}, ${n})`, t: lv.t.c ? constOf(CHAR) : CHAR, ro: lv.ro,
        set: (v) => `(${lv.set(`$.setCharAt(${lv.c}, ${n}, $ch = ${v})`)}, $ch)`.replaceAll('$ch', this.temp()),
        ptr: () => `$.move($.lit(${lv.c}), ${n})`,
      };
    }
    if (b.t.k === 'arr') {
      const el = b.t.c ? constOf(b.t.of) : b.t.of;
      const [pb, bc] = this.hold(b.c, !twice || isPure(e.a));
      const [pi, n] = this.hold(ic, !twice || isPure(e.i));
      const pre = pb + pi;
      if (el.k === 'arr') return { pre, c: `$.el(${bc}, ${n})`, t: el, ro: 'invalid array assignment', ptr: () => `$.el(${bc}, ${n})` };
      if (isWhole(el)) return { pre, c: `$.el(${bc}, ${n})`, t: el, set: (v) => (isObj(el) ? `${bc}[${n}] = ${v}` : `$.el(${bc}, ${n}).$set(${v})`), ptr: () => `$.oat(${bc}, ${n})` };
      return { pre, c: this.elementOr(`${bc}[${n}]`, el), t: el, set: (v) => `${bc}[${n}] = ${v}`, ptr: () => `$.p(${bc}, ${n})` };
    }
    if (isPtr(b.t)) {
      if (isWhole(b.t.to)) {
        const c = i.cv === 0 ? b.c : `$.omove(${b.c}, ${ic})`;
        return { pre: '', c, t: b.t.to, set: (v) => (isObj(b.t.to) ? `$.oput(${c}, ${v})` : `${c}.$set(${v})`), ptr: () => c };
      }
      if (b.t.to.k === 'void') throw this.err(`'void*' can't be used with [ ] — cast it to a type first, for example (byte*)p`, e);
      const [pb, bc] = this.hold(b.c, isPure(e.a));
      const [pi, n] = this.hold(ic, !twice || isPure(e.i));
      const at = `${bc}.a[${bc}.i+${n}]`;
      const el = b.t.to;
      if (el.k === 'arr') return { pre: pb + pi, c: at, t: el, ro: 'invalid array assignment', ptr: () => at };
      return { pre: pb + pi, c: this.elementOr(at, el), t: el, set: (v) => `${at} = ${v}`, ptr: () => `$.move(${bc}, ${n})` };
    }
    throw this.err(`subscripted value is neither array nor String (it's ${typeName(b.t)})`, e);
  }
  /** Reading past the end gives 0 instead of nothing (a real board would read some other variable). */
  elementOr(c, t) {
    return `(${c} ?? ${isNum(t) ? '0' : t.k === 'String' ? '""' : 'null'})`;
  }

  derefPlace(r, pure, e) {
    if (r.t.k === 'arr') r = this.decay(r);
    if (isCls(r.t)) {
      const o = this.operator('operator*', r, [], [e.a], e, true);
      if (!o) throw this.err(`no match for 'operator*' on '${typeName(r.t)}'`, e);
      return o.t.k === 'ref' ? this.derefPlace({ c: o.c, t: ptr(o.t.to) }, false, e) : this.value(o);
    }
    if (r.t.k === 'fn') return this.value(r);
    if (!isPtr(r.t)) throw this.err(`invalid type argument of unary '*' (it's ${typeName(r.t)}, not a pointer)`, e);
    const t = r.t.to;
    if (t.k === 'void') throw this.err(`'void*' doesn't say what it points to — cast it first, for example *(int*)p`, e);
    if (isWhole(t)) return { pre: '', c: r.c, t, set: (v) => (isObj(t) ? `$.oput(${r.c}, ${v})` : `${r.c}.$set(${v})`), ptr: () => r.c };
    const [pre, p] = this.hold(r.c, pure);
    const at = `${p}.a[${p}.i]`;
    if (t.k === 'arr') return { pre, c: at, t, ro: 'invalid array assignment', ptr: () => at };
    return { pre, c: this.elementOr(at, t), t, set: (v) => `${at} = ${v}`, ptr: () => p };
  }

  address(e) {
    const x = e.a;
    if (x.k === 'id') {
      const s = this.find(x);
      if (!s) {
        const r = this.ident(x);
        if (r.t.k === 'fn' || r.t.k === 'overload' || r.t.k === 'ptr') return r;
        if (isObj(r.t)) return { c: r.c, t: ptr(r.t) }; // &Wire
      }
    }
    if (x.k === 'id' && x.q?.k === 'cls' && !this.find(x)) throw this.err(`pointers to member functions aren't supported in the simulator`, e);
    const p = this.place(x);
    if (p.r?.t.k === 'fn') return p.r;
    if (!p.ptr || (p.r && !p.r.lv && !isWhole(p.t))) throw this.err(`lvalue required as unary '&' operand (only a variable has an address)`, e);
    if (p.t.k === 'arr') {
      const g = this;
      return { t: ptr(p.t), arr: p.c, get c() { return `(${p.pre}$.p([${p.ptr.call(g)}]))`; } };
    }
    const c = p.ptr();
    return { c: p.pre ? `(${p.pre}${c})` : c, t: ptr(p.t), owner: p.owner };
  }
  /** Something looks at the bytes behind this pointer. */
  rawTarget(r) {
    if (isCls(r.t.to)) this.raw(r.t.to.d);
    if (r.owner) this.raw(r.owner);
  }

  // ---------- assignment

  assign(e) {
    this.dyn = true;
    if (e.op === '=') {
      const p = this.place(e.a);
      if (isCls(p.t)) {
        const r = e.b.k === 'initlist' ? { c: this.initial(plain(p.t), { init: e.b }, e.b), t: plain(p.t), tmp: true } : this.expr(e.b);
        this.writable(p, e, e.a.name);
        const own = this.operator('operator=', this.read(p), [r], [e.a, e.b], e);
        if (own) return own;
        const v = same(r.t, p.t) || this.isBase(p.t, r.t) ? r.c : this.convert(r, plain(p.t), e.b);
        return { c: `${this.read(p).c}.$set(${v})`, t: p.t, lv: true };
      }
      this.writable(p, e, e.a.name);
      const v = e.b.k === 'initlist' ? this.initial(plain(p.t), { init: e.b }, e.b) : this.convert(this.expr(e.b), plain(p.t), e.b);
      if (v.includes('yield') && e.a.k !== 'id') {
        // the right side runs first
        const t = this.temp();
        return { c: `(${t} = ${v}, ${p.pre}${p.set(t)})`, t: p.t, lv: true };
      }
      return { c: `(${p.pre}${p.set(v)})`, t: p.t, lv: true };
    }
    const op = e.op.slice(0, -1);
    const p = this.place(e.a, true);
    let rhs = this.expr(e.b);
    if (isWhole(p.t)) {
      const r = this.operator(`operator${e.op}`, this.read(p), [rhs], [e.a, e.b], e);
      if (r) return r;
      const v = this.operator(`operator${op}`, this.read(p), [rhs], [e.a, e.b], e);
      throw this.err(`no match for 'operator${e.op}' on '${typeName(p.t)}'${v ? ` — write a = a ${op} b` : ''}`, e);
    }
    this.writable(p, e, e.a.name);
    let first = '';
    if (rhs.c?.includes('yield') && rhs.text === undefined) {
      const t = this.temp();
      first = `${t} = ${rhs.c}, `;
      rhs = { ...rhs, c: t };
    }
    let v;
    if (p.t.k === 'String') {
      if (op !== '+') throw this.err(`String only supports += (not ${e.op})`, e);
      v = `$.join(${p.c}, ${this.strOf(rhs, e.b)})`;
    } else if (isPtr(p.t)) {
      if (op !== '+' && op !== '-') throw this.err(`invalid operands of types '${typeName(p.t)}' and '${typeName(rhs.t)}' to '${e.op}'`, e);
      this.needNum(rhs, e.b, e.op);
      const n = this.num(rhs, promote(nk(rhs.t)));
      v = this.move({ c: p.c, t: p.t }, op === '-' ? `-${n}` : n, e).c;
    } else {
      this.needNum({ t: p.t }, e, e.op);
      v = this.convert(this.binary(op, { c: p.c, t: plain(p.t) }, rhs, e), plain(p.t), e, true);
    }
    return { c: `(${first}${p.pre}${p.set(v)})`, t: p.t, lv: true };
  }

  incdec(e, stmt) {
    this.dyn = true;
    const p = this.place(e.a, true);
    const plus = e.op === '++';
    if (isWhole(p.t)) {
      const r = this.operator(`operator${e.op}`, this.read(p), e.k === 'post' ? [lit(0, intT())] : [], [e.a, e.a], e) ?? this.operator(`operator${e.op}`, this.read(p), [], [e.a], e);
      if (r) return r;
      throw this.err(`no match for 'operator${e.op}' on '${typeName(p.t)}'`, e);
    }
    this.writable(p, e, e.a.name);
    let next;
    if (isPtr(p.t)) next = (x) => this.move({ c: x, t: p.t }, plus ? '1' : '-1', e).c;
    else {
      if (!isNum(p.t) || (p.t.k === 'bool' && (!plus || target.wide)) || (p.t.k === 'enum' && (p.t.d.scoped || target.wide))) {
        throw this.err(`invalid operand to '${e.op}' (${typeName(p.t)})${p.t.k === 'enum' ? ` — write x = (${typeName(p.t)})(x + 1)` : ''}`, e);
      }
      const k = nk(p.t);
      const pk = promote(k);
      const one = (x) => (pk === 'f' ? `Math.fround(${x}${e.op[0]}1)` : pk === 'd' ? `(${x}${e.op[0]}1)` : pk === 'i64' || pk === 'u64' ? `$.${pk}(${x}${e.op[0]}1)` : wrapInt(`${x}${e.op[0]}1`, pk));
      next = (x) => (k === 'bool' ? 'true' : convNum(one(x), pk, k));
    }
    if (stmt || e.k === 'pre') return { c: `(${p.pre}${p.set(next(p.c))})`, t: p.t, lv: true };
    const t = this.temp();
    return { c: `(${p.pre}${t} = ${p.c}, ${p.set(next(t))}, ${t})`, t: plain(p.t) };
  }

  // ---------- conversions

  /** Code for r as a value of type `to`, the way an assignment or argument converts it. forced: no complaints. */
  convert(r, to, node, forced = false) {
    if (r.t.k === 'overload') return this.chooseOverload(r, to, node);
    if (r.t.k === 'arr' && to.k !== 'arr') r = this.decay(r);
    const from = r.t;
    const a = nk(from);
    const b = nk(to);
    const cant = (hint = '') => this.err(`cannot convert '${typeName(plain(from))}' to '${typeName(plain(to))}'${hint}`, node);
    if (from.k === 'void') throw to.k === 'void' ? cant() : this.err('void value not ignored as it ought to be (this function gives nothing back)', node);
    if (a && b) {
      const sameEnum = from.k === 'enum' && to.k === 'enum' && from.d === to.d;
      if (!forced && !sameEnum) {
        if (from.k === 'enum' && from.d.scoped) throw cant(` — write (${typeName(plain(to))})value`);
        if (to.k === 'enum' && (to.d.scoped || target.wide)) throw cant(` — write (${typeName(plain(to))})value`);
      }
      return r.cv !== undefined ? lit(r.cv, to).c : convNum(r.c, a, b);
    }
    if (isCls(from) && !same(from, to)) {
      if (isCls(to) && this.isBase(to, from)) return `new ${this.jsClass(to.d)}().$set(${r.c})`;
      const v = this.userConvert(r, to, node);
      if (v) return this.convert(v, to, node, forced);
      if (!isCls(to)) throw cant();
    }
    if (isObj(from) && !same(from, to)) {
      const v = this.objConvert(r, to, node);
      if (v !== null) return v;
      if (!isCls(to)) throw cant();
    }
    switch (to.k) {
      case 'void': return r.c;
      case 'bool': return this.truth(r, node);
      case 'String':
        if (from.k === 'String') return r.c;
        if (isCharPtr(from) || from.k === 'null' || r.zero) return this.textOf(r, node);
        if (isNum(from)) throw this.err(`conversion from '${typeName(plain(from))}' to String requested — use String(${from.k === 'char' ? "'a'" : 'number'})`, node);
        throw cant();
      case 'ptr': return this.convertPtr(r, to, node, cant);
      case 'fn':
        if (from.k === 'null' || r.zero) return 'null';
        if (from.k !== 'fn') throw cant();
        if (from.params.length !== to.params.length) {
          throw this.err(`this function takes ${from.params.length} argument${from.params.length === 1 ? '' : 's'}, but one with ${to.params.length} is needed here`, node);
        }
        return r.c;
      case 'cls': return this.convertObject(r, to, node, cant);
      case 'obj':
        if (same(from, to) || this.isBase(to, from)) return r.c;
        return this.objFrom(r, to, node, cant);
      case 'arr':
        if (from.k === 'arr' && same(from, to)) return r.c;
        throw cant();
      case 'va_list': return r.c;
    }
    if (from.k === 'String' && b) throw cant(isFloatKind(b) ? ' (use .toFloat())' : ' (use .toInt())');
    if (isCharPtr(from) && b) throw cant(to.k === 'char' ? ` — one character goes in single quotes: 'a'` : isFloatKind(b) ? ' (use atof())' : ' (use atoi())');
    throw cant();
  }
  convertPtr(r, to, node, cant) {
    const from = r.t;
    if (from.k === 'null' || r.zero) return 'null';
    if (from.k === 'String' && isCharPtr(to)) throw cant(' — use .c_str()');
    if (from.k === 'fn' && to.to.k === 'void') return r.c;
    if (!isPtr(from)) throw cant(from.k === 'char' && isCharPtr(to) ? ` — text goes in double quotes: "a"` : isWhole(from) && same(from, to.to) ? ' — write & before it to pass its address' : '');
    const x = from.to;
    const y = to.to;
    if (x.c && !y.c && x.k !== 'char' && y.k !== 'arr') throw this.err(`invalid conversion from '${typeName(from)}' to '${typeName(to)}' (it would allow changing something that is const)`, node);
    if (same(x, y)) return r.c;
    if (y.k === 'void') {
      this.rawTarget(r);
      return r.arr ? startOf(r.arr, x) : r.c;
    }
    if (isWhole(x) && isWhole(y) && this.isBase(y, x)) return r.c;
    // the Uno's compiler lets these pass with a warning, the ESP32's does not
    const bytes = (t) => nk(t) && layout(t)[0] === 1;
    if (!target.wide && (x.k === 'void' || (bytes(x) && bytes(y)))) return this.recast(r, to, node).c;
    throw cant(` — write (${typeName(plain(to))})value if you are sure`);
  }
  convertObject(r, to, node, cant) {
    const from = r.t;
    if (same(from, to)) return this.copyOf(r);
    const made = this.convertingCtor(r, to, node);
    if (made) return made;
    throw cant();
  }
  /** A copy of an object, unless it is a new one already. */
  copyOf(r) {
    if (r.tmp) return r.c;
    const own = this.copyCtor(r);
    return own ?? `${r.c}.$copy()`;
  }

  castNode(e) {
    const t = this.ty(e.t);
    if (e.a.k === 'initlist') return this.make({ k: 'make', t, init: e.a, args: null, at: e.at });
    if (t.k === 'ref') {
      const r = this.expr(e.a);
      if (isWhole(t.to)) return { ...this.cast(this.address({ k: 'addr', a: e.a, at: e.at }), ptr(t.to), e), t: t.to, lv: true };
      return same(r.t, t.to) ? r : this.read(this.place(e));
    }
    return this.cast(this.expr(e.a, t.k === 'void'), t, e);
  }
  /** (type)value */
  cast(r, t, node) {
    if (t.k === 'void') return { c: r.c ?? '0', t };
    if (r.t.k === 'overload') return { c: this.chooseOverload(r, t, node), t };
    if (r.t.k === 'arr') {
      const d = this.decay(r);
      if (!isPtr(t)) r = d;
      else return this.recast(d, t, node);
    }
    if (isNum(r.t) && isNum(t)) return r.cv !== undefined ? { ...lit(r.cv, plain(t)), zero: r.zero && t.k !== 'enum' } : { c: this.convert(r, t, node, true), t: plain(t) };
    if (isPtr(t)) {
      if (r.t.k === 'null' || r.zero) return { c: 'null', t };
      if (isPtr(r.t)) return this.recast(r, t, node);
      // (void *)i: a number that travels as a pointer, for example to a task
      if (isInt(r.t) && t.to.k === 'void') return { c: `$.fakePointer(${r.c})`, t };
      if (isNum(r.t)) throw this.err(`a number can't be used as an address in the simulator`, node);
      if (r.t.k === 'fn') return { c: r.c, t };
    }
    if (isPtr(r.t) && isInt(t)) return { c: this.convert({ c: `$.addr(${r.c})`, t: uintT() }, t, node), t: plain(t) };
    if (isPtr(r.t) && t.k === 'bool') return { c: this.truth(r, node), t };
    if (t.k === 'fn' && (r.t.k === 'fn' || (isPtr(r.t) && r.t.to.k === 'void'))) return { c: r.c, t };
    if (t.k === 'String') return this.makeString([r], [node.a ?? node], node);
    if (isCls(t)) {
      if (same(r.t, t)) return { c: this.copyOf(r), t: plain(t), tmp: true };
      return { c: this.construct(plain(t), [r], [node.a ?? node], node, true), t: plain(t), tmp: true };
    }
    if (isCls(r.t) || isObj(r.t)) return { c: this.convert(r, t, node, true), t: plain(t) };
    if (isObj(t)) return this.makeObj(t, [node.a ?? node], node);
    throw this.err(`invalid cast from '${typeName(r.t)}' to '${typeName(t)}'`, node);
  }
  /** Looks at the same memory as another type. */
  recast(r, to, node) {
    const x = r.t.to;
    const y = to.to;
    const out = (c) => ({ c, t: to });
    if (same(x, y) || (nk(x) && nk(y) && arrayOf(nk(x)) === arrayOf(nk(y)))) {
      const g = { t: to, text: isCharPtr(to) ? r.text : undefined, lit: r.lit };
      Object.defineProperty(g, 'c', { get: () => r.c });
      return g;
    }
    if (y.k === 'void') {
      this.rawTarget(r);
      return out(r.arr ? startOf(r.arr, x) : r.c);
    }
    const c = r.arr ? startOf(r.arr, x) : r.c;
    if (nk(y)) {
      this.rawTarget(r);
      if (isObj(x)) throw this.err(`a '${typeName(x)}' can't be looked at byte by byte in the simulator`, node);
      return out(`$.as(${c}, ${arrayOf(nk(y))})`);
    }
    if (isCls(y)) {
      if (isCls(x) && (this.isBase(x, y) || this.isBase(y, x))) return out(c);
      if (isObj(x)) throw this.err(`invalid cast from '${typeName(r.t)}' to '${typeName(to)}'`, node);
      this.raw(y.d);
      this.rawTarget(r);
      return out(`$.asObject(${c}, ${this.jsClass(y.d)})`);
    }
    return out(c);
  }

  // ---------- making values

  /** Type(…) and Type{…} */
  make(e) {
    const t = this.ty(e.t);
    if (t.k === 'auto') throw this.err('auto needs a value here', e);
    if (e.init) {
      if (isNum(t) && e.init.items.length === 1) return this.cast(this.expr(e.init.items[0]), t, e);
      return { c: this.initial(plain(t), { init: { ...e.init, direct: true } }, e), t: plain(t), tmp: isWhole(t) };
    }
    if (isObj(t)) return this.makeObj(t, e.args, e);
    if (isCls(t)) return { c: this.construct(plain(t), e.args.map((a) => this.argValue(a)), e.args, e, true), t: plain(t), tmp: true };
    if (t.k === 'String') return this.makeString(e.args.map((a) => this.expr(a)), e.args, e);
    if (t.k === 'void') return { c: 'undefined', t };
    if (!e.args.length) return isNum(t) ? lit(0, plain(t)) : { c: this.zero(t, e), t: plain(t) };
    if (e.args.length !== 1) throw this.err(`${typeName(t)}() takes one value`, e);
    return this.cast(this.expr(e.args[0]), t, { ...e, a: e.args[0] });
  }
  makeString(rs, nodes, node) {
    const S = (c) => ({ c, t: STRING });
    if (!rs.length) return S('""');
    if (rs.length > 2) throw this.err('too many arguments to String()', node);
    const r = this.decay(rs[0]);
    if (rs[1]) this.needNum(rs[1], nodes[1], 'String()');
    const arg = rs[1] ? this.num(rs[1], intT().k) : undefined;
    if (isText(r.t) || r.t.k === 'null') return S(arg !== undefined ? `$.substring(${this.textOf(r, nodes[0])}, 0, ${arg})` : this.textOf(r, nodes[0]));
    if (isNum(r.t) && !r.t.d?.scoped) return S(this.numberText(r, arg));
    if (isObj(r.t)) {
      const s = this.objText(r);
      if (s) return S(s);
    }
    if (isCls(r.t)) {
      const v = this.userConvert(r, STRING, node);
      if (v) return S(this.convert(v, STRING, node));
    }
    throw this.err(`no matching String constructor for '${typeName(r.t)}'`, node);
  }

  newValue(e) {
    this.dyn = true;
    const t = this.ty(e.t);
    const p = ptr(t);
    if (e.n) {
      const n = this.convert(this.expr(e.n), uintT(), e.n);
      if (isWhole(t)) return { c: `$.first(${this.manyObjects(t, n, e)})`, t: p };
      if (e.init) return { c: `$.p(${this.initial(arr(t, this.constValue(e.n)), { init: e.init }, e)})`, t: p };
      const ctor = arrayOf(nk(t));
      return { c: ctor ? `$.p(new ${ctor}(${n}))` : `$.p(new Array(${n}).fill(${this.zero(t, e)}))`, t: p };
    }
    if (t.k === 'arr') throw this.err('new needs the size in [ ]', e);
    const v = this.initial(plain(t), { init: e.init, args: e.args }, e);
    return isWhole(t) ? { c: v, t: p } : { c: `$.p(${this.box(v, t)})`, t: p };
  }
  deleteValue(e) {
    const r = this.expr(e.a);
    if (!isPtr(r.t)) throw this.err(`type '${typeName(r.t)}' given to 'delete', expected a pointer`, e);
    const d = isCls(r.t.to) ? this.destroyer(r.t.to.d) : null;
    return { c: d ? `(yield* $.del(${r.c}, ${d}, ${e.many}))` : `(${r.c}, undefined)`, t: VOID };
  }

  sizeOf(e) {
    let t;
    if (e.t) t = this.ty(e.t);
    else {
      const saved = this.ctx?.temps;
      const texts = this.flash;
      this.flash = true; // only its size is used
      const r = this.expr(e.a);
      this.flash = texts;
      if (this.ctx) this.ctx.temps = saved;
      t = r.t;
      if (t.k === 'arr' && t.n === null) return { c: `(${r.c}.length*${layout(t.of)[0]})`, t: uintT() };
    }
    if (t.k === 'ref') t = t.to;
    if (t.k === 'void') throw this.err('sizeof(void) has no meaning', e);
    if (t.k === 'arr' && typeof t.n !== 'number') throw this.err('the size of this array is not known here', e);
    return lit(layout(t)[0], uintT());
  }

  /** The value of an expression that must be known before the sketch runs, or undefined. */
  constValue(e) {
    const saved = [this.ctx.temps, this.dyn, this.flash];
    this.flash = true;
    try {
      const r = this.expr(e);
      return isNum(r.t) ? r.cv : undefined;
    } finally {
      [this.ctx.temps, this.dyn, this.flash] = saved;
    }
  }
  constInt(e, what) {
    const v = this.constValue(e);
    if (v === undefined || !Number.isFinite(v)) throw this.err(`${what} must be a constant (use a number, a #define or a const int)`, e);
    return Math.trunc(v);
  }

  // ---------- calls

  callValue(e, stmt) {
    const r = this.call(e, stmt);
    if (r.t.k !== 'ref') return r;
    if (stmt) return { c: r.c, t: r.t.to };
    return this.read(this.derefPlace({ c: r.c, t: ptr(r.t.to) }, false, e));
  }
  /** What a call gives, by the function's return type. */
  result(c, ret) {
    if (ret.k === 'ref' && (isWhole(ret.to) || ret.to.k === 'arr')) return { c, t: ret.to, lv: true };
    return { c, t: ret, tmp: isWhole(ret) };
  }
  /** An argument: a value, or a { … } list that waits for the parameter's type. */
  argValue(a) {
    return a.k === 'initlist' ? { t: T('init'), list: a } : this.expr(a);
  }

  call(e, stmt) {
    this.dyn = true;
    const f = e.f;
    if (f.k === 'member') return this.memberCall(f, e.args, e, stmt);
    if (f.k === 'id') {
      const s = this.find(f);
      if (s && !s.field) return this.callThrough(this.read(this.symPlace(this.use(s, f), f)), e, f.name);
      if (s) return this.callThrough(this.expr(f), e, f.name);
      if ((!f.q || f.q.k === 'cls') && !f.up) {
        const own = this.ownMethods(f);
        // print("…") inside a class that inherits from Print
        if (!f.q && this.ctx.cls && this.ctx.self && this.meansPrint(this.ctx.cls, f.name, own?.list, e.args)) {
          return this.objCall({ c: '$this', t: { k: 'obj', name: this.objBase(this.ctx.cls) } }, f, e.args, e, stmt);
        }
        if (own) return this.callMethod(own.list, own.self, e.args, e, f.name, !!f.q);
      }
      if (f.q) throw this.err(`'${f.name}' is not a member of '${typeName(f.q)}'`, f);
      const fs = this.funcs.get(f.name);
      const b = this.builtins[f.name];
      if (fs && !(b && !fs.some((F) => this.fits(F, e.args.length)))) return this.callFunction(fs, e, f);
      if (b) return b(this, e.args, e, stmt);
      this.ident(f); // says what is wrong
      throw this.err(`'${f.name}' cannot be used as a function`, e);
    }
    return this.callThrough(this.expr(f), e, 'this');
  }
  /** Calls a function pointer, a lambda or an object with operator(). */
  callThrough(r, e, name) {
    if (isCls(r.t)) {
      const o = this.operator('operator()', r, e.args.map((a) => this.argValue(a)), [e.f, ...e.args], e, true);
      if (o) return o;
    }
    if (isPtr(r.t) && r.t.to.k === 'fn') r = { c: r.c, t: r.t.to };
    if (r.t.k !== 'fn') throw this.err(`'${name}' cannot be used as a function (it's a ${typeName(r.t)})`, e);
    const ps = r.t.params;
    if (e.args.length !== ps.length && !r.t.variadic) throw this.err(`too ${e.args.length > ps.length ? 'many' : 'few'} arguments: this function takes ${ps.length}`, e);
    const args = ps.map((p, i) => this.passArg(e.args[i], this.argValue(e.args[i]), this.norm(p)));
    if (r.t.variadic) args.push(this.varArgs(e.args.slice(ps.length)));
    return this.result(`(yield* ${r.c}(${args.join(', ')}))`, this.norm(r.t.ret));
  }
  fits(F, n) {
    const ps = F.node.params;
    return n >= ps.filter((p) => !p.def && !F.defs?.[ps.indexOf(p)]).length && (n <= ps.length || F.node.variadic);
  }
  callFunction(list, e, f) {
    const { F, rs } = this.pick(list, e.args, f.name, e, f.targs);
    this.reach(F, e);
    return this.result(`(yield* ${F.js}(${this.passArgs(F, e.args, rs, e).join(', ')}))`, F.ret);
  }
  /** Arguments of a call to F, with default values for the ones that are missing. */
  passArgs(F, nodes, rs, e) {
    const out = F.params.map((p, i) => {
      if (i < nodes.length) return this.passArg(nodes[i], rs[i], p.t);
      return this.asGlobal(F, () => (p.def.k === 'initlist' ? this.initial(p.t, { init: p.def }, e) : this.passArg(p.def, this.expr(p.def), p.t)));
    });
    if (F.node.variadic) out.push(this.varArgs(nodes.slice(F.params.length)));
    return out;
  }
  passArg(e, r, pt) {
    if (r.list) return this.initial(plain(pt.k === 'ref' ? pt.to : pt), { init: r.list }, e);
    if (pt.k !== 'ref') return this.convert(r, plain(pt), e);
    const to = pt.to;
    if (isWhole(to) || to.k === 'arr') {
      if (same(r.t, to) || this.isBase(to, r.t) || (to.k === 'arr' && r.t.k === 'arr' && same(r.t.of, to.of) && to.n == null)) {
        if (r.t.c && !to.c) throw this.err(`'${typeName(r.t)}' can't be passed to a function that may change it ('${typeName(pt)}')`, e);
        return r.c;
      }
      if (to.c || pt.rv) return this.convert(r, plain(to), e);
      throw this.err(`cannot pass a '${typeName(plain(r.t))}' where '${typeName(pt)}' is needed`, e);
    }
    if (r.lv && same(r.t, to)) {
      if (r.t.c && !to.c) throw this.err(`'${typeName(r.t)}' can't be passed to a function that may change it ('${typeName(pt)}')`, e);
      const p = this.place(e);
      return p.pre ? `(${p.pre}${p.ptr()})` : p.ptr();
    }
    if (pt.rv || to.c) return `$.p(${this.box(this.convert(r, plain(to), e), to)})`;
    if (r.lv) throw this.err(`cannot pass a '${typeName(plain(r.t))}' variable where '${typeName(pt)}' is needed — the types must be the same`, e);
    throw this.err(`'${typeName(pt)}' needs a variable here, not a value (the function changes it)`, e);
  }

  /** How well r fits a parameter: 0 is exact, Infinity is not at all. */
  rank(r, pt) {
    let to = pt;
    if (pt.k === 'ref') {
      to = pt.to;
      if (!to.c && !pt.rv) {
        if (r.list) return Infinity;
        if (!(r.lv || isWhole(r.t)) || r.t.c) return Infinity;
        return same(r.t, to) ? 0 : this.isBase(to, r.t) ? 2 : Infinity;
      }
    }
    if (r.list) return isCls(to) || r.list.items.length < 2 ? 4 : Infinity;
    if (r.t.k === 'overload') return to.k === 'fn' ? 0 : Infinity;
    const x = to.k === 'arr' ? r.t : this.decay(r).t;
    if (same(x, to)) return isPtr(x) && isPtr(to) && !!x.to.c !== !!to.to.c ? (x.to.c ? (x.to.k === 'char' && r.lit !== undefined ? 1.5 : Infinity) : 0.5) : 0;
    const a = nk(x);
    const b = nk(to);
    if (a && b) {
      if (x.k === 'enum' && x.d.scoped) return Infinity;
      if (to.k === 'enum') return Infinity;
      if (b === promote(a) && b !== a) return 1;
      if (a === 'f' && b === 'd') return 1;
      return 2;
    }
    if (isPtr(to)) {
      if (x.k === 'null') return 1;
      if (r.zero) return 2.2;
      if (isPtr(x)) return to.to.k === 'void' ? 2.5 : isWhole(x.to) && this.isBase(to.to, x.to) ? 2 : Infinity;
      return Infinity;
    }
    if (to.k === 'fn') return x.k === 'fn' && x.params.length === to.params.length ? 0.5 : x.k === 'null' || r.zero ? 2 : Infinity;
    if (to.k === 'bool' && (isPtr(x) || x.k === 'fn')) return 3;
    if (to.k === 'String') return isCharPtr(x) ? 5 : isCls(x) && this.canConvert(r, to) ? 6 : isObj(x) && this.objText(r) ? 6 : Infinity;
    if (isWhole(to)) {
      if (this.isBase(to, x)) return 2;
      return isCls(to) && this.canConstruct(r, to) ? 5 : isObj(to) && this.objFits(r, to) ? 5 : Infinity;
    }
    if (isCls(x)) return this.canConvert(r, to) ? 6 : Infinity;
    if (isObj(x)) return this.objConvert(r, to, null, true) ? 6 : Infinity;
    return Infinity;
  }

  /** Chooses the overload that fits the arguments best → { F, rs }. */
  pick(list, args, name, node, targs, isConst = false) {
    const rs = args.map((a) => this.argValue(a));
    return { F: this.pickFor(list, rs, args, name, node, targs, isConst), rs };
  }
  pickFor(list, rs, args, name, node, targs, isConst = false) {
    const n = rs.length;
    const byCount = list.filter((F) => this.fits(F, n) && (!isConst || F.isConst || F.isStatic || F.kind === 'ctor' || !F.d));
    if (!byCount.length) {
      if (isConst && list.some((F) => this.fits(F, n))) throw this.err(`${name}() may change the object, so it can't be called on a const one (add const after its parentheses)`, node);
      const ps = list[0].node.params;
      const need = ps.filter((p) => !p.def).length;
      if (list.length > 1) throw this.err(`no version of ${name}() takes ${n} argument${n === 1 ? '' : 's'}`, node);
      throw this.err(`too ${n > ps.length ? 'many' : 'few'} arguments to function '${name}' (it takes ${need === ps.length ? need : `${need} to ${ps.length}`})`, node);
    }
    if (byCount.length === 1 && !byCount[0].node.tparams) return this.sig(byCount[0]);
    let best = [];
    let close = null;
    for (let F of byCount) {
      if (F.node.tparams) {
        F = this.deduce(F, rs, targs);
        if (!F) continue;
      } else if (targs) continue;
      this.sig(F);
      const costs = rs.map((r, i) => (i < F.params.length ? this.rank(r, F.params[i].t) : 9));
      if (F.d && !F.isStatic && F.kind === 'fn') costs.push(!isConst && F.isConst ? 0.5 : 0);
      close ??= F;
      if (costs.some((c) => c === Infinity)) continue;
      const beats = (a, b) => a.every((c, i) => c <= b[i]) && a.some((c, i) => c < b[i]);
      if (best.some((b) => beats(b.costs, costs))) continue;
      best = best.filter((b) => !beats(costs, b.costs));
      best.push({ F, costs });
    }
    if (best.length > 1) best = best.some((b) => !b.F.of) ? best.filter((b) => !b.F.of) : best.slice(0, 1);
    if (best.length === 1) return best[0].F;
    const given = rs.map((r) => (r.list ? '{…}' : typeName(plain(r.t)))).join(', ');
    if (best.length) throw this.err(`call of overloaded '${name}(${given})' is ambiguous — more than one version fits equally well`, node);
    if (byCount.length === 1 && close) {
      const i = rs.findIndex((r, k) => close.params[k] && this.rank(r, close.params[k].t) === Infinity);
      if (i >= 0) this.passArg(args[i], rs[i], close.params[i].t); // says what is wrong
    }
    throw this.err(`no matching function for call to '${name}(${given})'`, node);
  }
  chooseOverload(r, to, node) {
    if (to.k === 'fn') {
      for (const F of r.set) {
        this.sig(F);
        if (F.params.length === to.params.length && F.params.every((p, i) => same(p.t, this.norm(to.params[i])))) {
          this.reach(F, node);
          return F.js;
        }
      }
    }
    throw this.err(`no version of ${r.name}() fits here`, node);
  }

  // ---------- operators of classes

  /** a.operator+(b) or operator+(a, b), if there is one. keepRef: leave a reference as it is. */
  operator(name, A, rest, nodes, node, keepRef = false) {
    let r = null;
    const args = nodes.slice(1, 1 + rest.length);
    if (isCls(A.t)) {
      const m = this.methods(A.t.d, name);
      if (m) {
        const usable = m.filter((F) => this.fits(F, rest.length) && rest.every((x, i) => !F.node.params[i] || F.node.tparams || this.rank(x, this.sig(F).params[i].t) < Infinity));
        if (usable.length) {
          const F = this.pickFor(usable, rest, args, name, node, null, !!A.t.c);
          r = this.invoke(F, A, isPure(nodes[0]), this.passArgs(F, args, rest, node), node);
        }
      }
    }
    const free = !r && this.funcs.get(name);
    if (free) {
      const all = [A, ...rest];
      const usable = free.filter((F) => {
        if (!this.fits(F, all.length)) return false;
        const G = F.node.tparams ? this.deduce(F, all) : F;
        return !!G && all.every((x, i) => this.rank(x, this.sig(G).params[i].t) < Infinity);
      });
      if (usable.length) {
        const F = this.pickFor(usable, all, nodes, name, node);
        this.reach(F, node);
        r = this.result(`(yield* ${F.js}(${this.passArgs(F, nodes, all, node).join(', ')}))`, F.ret);
      }
    }
    if (!r) return this.objOperator?.(name, A, rest, node) ?? null;
    this.dyn = true;
    if (r.t.k === 'ref' && !keepRef) return this.read(this.derefPlace({ c: r.c, t: ptr(r.t.to) }, false, node));
    return r;
  }
}
export { arr, ptr, fnT, constOf, plain, typeKey };
