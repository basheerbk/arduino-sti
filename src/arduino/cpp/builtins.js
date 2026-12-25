// What a sketch can call besides its own code: the functions of Arduino and C, the methods of
// String, and the methods of library objects. SketchGen is the complete translator.
//
// Most functions are only a line of description (see sig() in libmeta.js). The macros of the
// real Arduino core (bitSet, min on the Uno…) are built as the same C++ expression, so types and
// overflow come out as on the board.
import { Gen } from './gen.js';
import { VOID, BOOL, CHAR, STRING, CSTR, isPure, lit } from './exprs.js';
import {
  T, ptr, constOf, plain, target, nk, isFloatKind, isNum, isInt, isCls, isObj, isPtr, isCharPtr, isText,
  intT, uintT, doubleT, promote, wrapInt, layout, typeName, same,
} from './types.js';
import { LIB_META, sigs, typeOf, methodSigs, methodNames, isPrint } from './libmeta.js';

const PRINTS = new Set(['print', 'println', 'write', 'printf']);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- small pieces of C++

const N = (v, at, suf = '') => ({ k: 'num', v, suf, at });
const F = (v, at) => ({ k: 'num', v, suf: '', float: true, at });
const bin = (op, a, b, at) => ({ k: 'bin', op, a, b, at });
const set = (op, a, b, at) => ({ k: 'assign', op, a, b, at });
const pick = (c, a, b, at) => ({ k: 'cond', c, a, b, at });
const cast = (t, a, at) => ({ k: 'cast', t, a, at });

export class SketchGen extends Gen {
  // ---------- calls of functions that the simulator provides

  need(args, node, least, most = least) {
    const n = args.length;
    if (n >= least && n <= most) return;
    const name = node.f?.name ?? node.name;
    throw this.err(`too ${n > most ? 'many' : 'few'} arguments to function '${name}' (it takes ${least === most ? least : `${least} to ${most}`})`, node);
  }
  /** list: the versions of the function (see sig() in libmeta.js); call(js, args) makes the code. */
  libCall(list, args, node, name, call) {
    const rs = args.map((a) => this.argValue(a));
    const f = this.version(list, rs, name, node);
    const c = call(f.js, rs.map((r, i) => this.libArg(r, f.params[i].w, args[i])));
    return this.libResult(f.gen ? `(yield* ${c})` : c, f.ret);
  }
  version(list, rs, name, node) {
    const n = rs.length;
    const fit = list.filter((f) => n <= f.params.length && f.params.slice(n).every((p) => p.opt));
    if (!fit.length) {
      const most = Math.max(...list.map((f) => f.params.length));
      const least = Math.min(...list.map((f) => f.params.filter((p) => !p.opt).length));
      throw this.err(`too ${n > most ? 'many' : 'few'} arguments to function '${name}' (it takes ${least === most ? least : `${least} to ${most}`})`, node);
    }
    if (fit.length === 1) return fit[0];
    let best = null;
    let least = Infinity;
    for (const f of fit) {
      const cost = rs.reduce((sum, r, i) => sum + this.rank(r, typeOf(f.params[i].w)), 0);
      if (cost < least) [best, least] = [f, cost];
    }
    if (best) return best;
    if (rs.some((r) => r.t.k === 'String') && fit.some((f) => f.params.some((p, i) => rs[i]?.t.k === 'String' && typeOf(p.w).asText))) {
      throw this.err(`cannot convert 'String' to 'const char*' for ${name}() — use .c_str()`, node);
    }
    throw this.err(`no matching function for call to '${name}(${rs.map((r) => (r.list ? '{…}' : typeName(plain(r.t)))).join(', ')})'`, node);
  }
  /** Code for one argument. Text arrives as a JavaScript string, everything else as C++ has it. */
  libArg(r, w, node) {
    const t = typeOf(w);
    if (r.list) return this.passArg(node, r, t);
    if (t.asText) {
      const d = this.decay(r);
      if (!isCharPtr(d.t) && d.t.k !== 'null' && !d.zero) {
        const v = isCls(d.t) ? this.userConvert(d, CSTR, node) : null;
        if (v) return this.textOf(v, node);
        this.convert(d, CSTR, node); // says what is wrong
      }
      return this.textOf(d, node);
    }
    if (t.asChar) {
      const c = this.convert(r, CHAR, node);
      return r.cv !== undefined ? JSON.stringify(String.fromCharCode(r.cv & 255)) : `String.fromCharCode(${c}&255)`;
    }
    if (isObj(t)) return this.passArg(node, r, { k: 'ref', to: t });
    return this.convert(r, t, node);
  }
  libResult(c, w) {
    const t = typeOf(w);
    if (t.asText) return this.textValue(c);
    if (t.k === 'f') return { c: `Math.fround(${c})`, t };
    return { c, t };
  }
  /** A char* that is known as a JavaScript string. */
  textValue(text) {
    return { t: CSTR, text, get c() { return `$.lit(${text})`; } };
  }

  /** word(high, low) */
  make(e) {
    if (e.args?.length === 2) {
      const t = this.ty(e.t);
      if (isInt(t) && t.k === uintT().k) return this.expr({ k: 'call', f: { k: 'id', name: 'makeWord', q: null, at: e.at }, args: e.args, at: e.at });
    }
    return super.make(e);
  }

  // ---------- print() and printf()

  /** Code for the text that print(value, format) shows. */
  printed(args, node, name) {
    const r = this.expr(args[0]);
    const d = this.decay(r);
    if (args[1]) {
      const y = this.expr(args[1]);
      if (!isNum(d.t) || !isNum(y.t)) {
        if (isText(d.t)) throw this.err(`${name}() takes one text at a time — call it again for the next part, or join them: String("a") + b`, node);
        throw this.err(`no matching function for call to '${name}(${typeName(plain(d.t))}, ${typeName(plain(y.t))})'`, node);
      }
      this.needNum(y, args[1], `${name}()`);
      return this.printedNumber(d, args[0], this.num(y, intT().k), y.cv);
    }
    if (isText(d.t)) return this.textOf(d, args[0]);
    if (isNum(d.t)) return this.printedNumber(d, args[0]);
    if (isObj(d.t)) {
      const s = this.objText(d);
      if (s) return s;
    }
    if (isCls(d.t)) {
      for (const t of [STRING, CSTR, doubleT(), intT()]) {
        const v = this.userConvert(d, t, node);
        if (v) return isNum(v.t) ? this.printedNumber(v, args[0]) : this.textOf(v, args[0]);
      }
    }
    if (d.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', args[0]);
    if (d.t.k === 'fn') throw this.err(`this prints a function, not what it gives back — call it with ()`, args[0]);
    if (isPtr(d.t)) throw this.err(`${name}() can't show a '${typeName(d.t)}' — ${r.t.k === 'arr' ? 'print the elements of the array one by one' : 'write * before it to print what it points to'}`, args[0]);
    throw this.err(`${name}() can't show a '${typeName(plain(d.t))}'${isCls(d.t) ? ' — print its parts one by one' : ''}`, args[0]);
  }
  printedNumber(r, node, arg, argValue) {
    this.needNum(r, node, 'print()');
    const k = nk(r.t);
    if (!target.wide && (k === 'i64' || k === 'u64')) throw this.err(`print() can't show a 'long long' on the Uno — convert it first: (long)value`, node);
    if (isFloatKind(k)) return `$.flt(${r.c}, ${arg ?? 2})`;
    if (k === 'char' && arg === undefined) return r.cv !== undefined ? JSON.stringify(String.fromCharCode(r.cv & 255)) : `String.fromCharCode(${r.c}&255)`;
    const v = r.cv !== undefined ? lit(r.cv, k === 'bool' ? intT() : r.t).c : k === 'bool' ? `+${r.c}` : r.c;
    if (arg === undefined || argValue === 10) return r.cv !== undefined ? JSON.stringify(String(Number(r.cv))) : `String(${v})`;
    return `$.int(${v}, ${arg}, ${k === 'i64' || k === 'u64' ? 64 : 32})`;
  }
  /** The bytes that write(…) sends, as text. */
  written(args, node) {
    this.need(args, node, 1, 2);
    const r = this.decay(this.expr(args[0]));
    if (args.length === 2) {
      const n = this.convert(this.expr(args[1]), uintT(), args[1]);
      if (!isPtr(r.t) || layout(r.t.to)[0] !== 1) throw this.err(`write() with a length needs a buffer of bytes or chars, not '${typeName(plain(r.t))}'${isPtr(r.t) ? ' — write (byte*) before it' : ''}`, args[0]);
      return `$.text(${r.c}, ${n})`;
    }
    if (isCharPtr(r.t) && !r.zero) return this.textOf(r, args[0]);
    if (r.t.k === 'String') throw this.err(`write() doesn't take a String — use print(), or .c_str()`, args[0]);
    this.needNum(r, args[0], 'write()');
    if (r.cv !== undefined) return JSON.stringify(String.fromCharCode(r.cv & 255));
    return `String.fromCharCode(${this.num(r, 'u8')})`;
  }
  /** The arguments behind a printf format → code for a VarArgs. */
  varArgs(args) {
    let kinds = '';
    const vals = args.map((a) => {
      const r = this.decay(this.expr(a));
      const k = nk(r.t);
      if (r.t.k === 'String') throw this.err(`a String can't be passed to a printf function — use .c_str()`, a);
      if (r.t.d?.scoped) throw this.err(`'${typeName(r.t)}' is an enum class, so convert it first: (int)value`, a);
      if (r.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', a);
      if (isFloatKind(k)) kinds += 'f';
      else if (k === 'i64' || k === 'u64') kinds += 'q';
      else if (k === 'i32' || k === 'u32') kinds += target.wide ? 'i' : 'l';
      else if (k) kinds += 'i';
      else if (isPtr(r.t) || r.t.k === 'null' || r.t.k === 'fn') {
        kinds += 'p';
        return r.text ?? r.c;
      } else throw this.err(`a '${typeName(plain(r.t))}' can't be passed to a printf function`, a);
      return k === 'bool' ? `+${r.c}` : r.c;
    });
    return `$.va('${kinds}', [${vals.join(', ')}])`;
  }

  // ---------- library objects

  objCall(o, f, args, e, stmt) {
    const { name } = o.t;
    const m = f.name;
    this.dyn = true;
    if (isPrint(name) && PRINTS.has(m) && (m !== 'printf' || target.wide)) return this.printCall(o, m, args, e);
    if (name === 'EEPROMClass' && (m === 'get' || m === 'put')) return this.eeprom(o, m, args, e);
    if (name === 'Ticker' && args.length === 3 && /^(attach|once)/.test(m)) return this.tickerWithValue(o, m, args, e);
    const list = methodSigs(name, m);
    if (!list) {
      if (m === 'printf' && isPrint(name)) throw this.err(`${f.obj?.name ?? 'this'}.printf() is only on the ESP32 — on the Uno use print(), or sprintf() into a char array`, f);
      throw this.err(`'${name}' has no member named '${m}'${this.didYouMean(m, methodNames(name))}`, f);
    }
    return this.libCall(list, args, e, m, (js, a) => `${o.c}.${js}(${a.join(', ')})`);
  }
  printCall(o, m, args, e) {
    let text;
    if (m === 'printf') {
      if (!args.length) throw this.err('printf() needs a text: printf("%d", x)', e);
      const fmt = this.libArg(this.expr(args[0]), 'text', args[0]);
      text = args.length > 1 ? `$.format(${fmt}, ${this.varArgs(args.slice(1))})` : /^"[^%]*"$/.test(fmt) ? fmt : `$.format(${fmt})`;
    } else if (m === 'write') text = this.written(args, e);
    else {
      this.need(args, e, m === 'print' ? 1 : 0, 2);
      text = args.length ? this.printed(args, e, m) : '';
      if (m === 'println') text = !text ? '"\\r\\n"' : /^"(?:[^"\\]|\\.)*"$/.test(text) ? `${text.slice(0, -1)}\\r\\n"` : `${text}+"\\r\\n"`;
    }
    return { c: `(yield* ${o.c}.out(${text}))`, t: uintT() };
  }
  /** ticker.attach(seconds, function, value): the function gets the value each time. */
  tickerWithValue(o, m, args, e) {
    const time = this.convert(this.expr(args[0]), typeOf(/_/.test(m) ? 'u64' : 'float'), args[0]);
    let f = this.decay(this.expr(args[1]));
    if (isPtr(f.t) && f.t.to.k === 'fn') f = { c: f.c, t: f.t.to };
    if (f.t.k !== 'fn' || f.t.params.length !== 1) throw this.err(`${m}() with a value needs a function that takes one value`, args[1]);
    const v = this.passArg(args[2], this.argValue(args[2]), this.norm(f.t.params[0]));
    return { c: `${o.c}.${m}(${time}, ((f, v) => () => f(v))(${f.c}, ${v}))`, t: VOID };
  }
  /** EEPROM.get(address, variable) and EEPROM.put(address, value) work with any type. */
  eeprom(o, m, args, e) {
    this.need(args, e, 2);
    const at = this.convert(this.expr(args[0]), intT(), args[0]);
    const isGet = m === 'get';
    const r = this.expr(args[1]);
    const cant = (t) => this.err(`EEPROM.${m}() can't store a '${typeName(t)}': it only keeps the bytes of the object itself, and the text is somewhere else — use a char array`, args[1]);
    if (r.t.k === 'String') throw cant(r.t);
    if (isCls(r.t)) {
      this.raw(r.t.d);
      return { c: `${o.c}.${m}All(${at}, ${r.c}, ${layout(r.t)[0]})`, t: VOID };
    }
    if (r.t.k === 'arr') {
      const el = this.leaf(r.t);
      if (!nk(el) && !isCls(el)) throw cant(r.t);
      if (isCls(el)) this.raw(el.d);
      return { c: `${o.c}.${m}All(${at}, $.p(${r.c}), ${layout(r.t)[0]})`, t: VOID };
    }
    const k = nk(r.t);
    if (!k) throw cant(r.t);
    const kind = k === 'char' ? (target.wide ? 'u8' : 'i8') : k;
    if (!isGet) return { c: `${o.c}.putOne(${at}, '${kind}', ${r.c})`, t: VOID };
    const p = this.place(args[1]);
    this.writable(p, e, args[1].name);
    return { c: `(${p.pre}${p.set(`${o.c}.getOne(${at}, '${kind}')`)})`, t: p.t };
  }
  objMethod(t, name) {
    return (isPrint(t.name) && PRINTS.has(name)) || methodSigs(t.name, name);
  }
  objField() {
    return null;
  }
  objIndex(b, e) {
    if (!LIB_META[b.t.name]?.index) return null;
    const i = this.expr(e.i);
    this.needNum(i, e.i, '[ ]');
    const [pre, n] = this.hold(this.num(i, intT().k), isPure(e.i));
    return { pre, c: `${b.c}.read(${n})`, t: T('u8'), set: (v) => `${b.c}.update(${n}, ${v})`, ptr: () => { throw this.err('the EEPROM has no address that a pointer can use', e); } };
  }
  objTruth(r) {
    for (let m = LIB_META[r.t.name]; m; m = LIB_META[m.base]) if (m.truth) return m.truth;
    return null;
  }
  objText() {
    return null;
  }
  objConvert() {
    return null;
  }
  objFits() {
    return false;
  }
  objFrom(r, to, node, cant) {
    throw cant();
  }
  /** DHT dht(2, DHT11) */
  makeObj(t, args, node) {
    const m = LIB_META[t.name];
    if (!m.ctors.length) throw this.err(`a '${t.name}' can't be made — use the one that is already there${t.name === 'HardwareSerial' ? ' (Serial)' : ''}`, node);
    this.dyn = true;
    const least = Math.min(...m.ctors.map((c) => c.params.filter((p) => !p.opt).length));
    if (args.length < least) throw this.err(`'${t.name}' needs its values in brackets: ${t.name} ${node.name ?? 'name'}(…) takes ${plural(least, 'value')}`, node);
    return { ...this.libCall(m.ctors, args, node, t.name, (js, a) => `new $lib.${t.name}(${['$', ...a].join(', ')})`), t: plain(t), tmp: true };
  }
  objZero(t, node) {
    if (this.objNeedsArgs(t)) throw this.err(`every '${t.name}' needs its values in brackets`, node);
    return `new $lib.${t.name}($)`;
  }
  /** What a library object takes in memory (compile.js adds what its library takes). */
  objBytes(t) {
    return LIB_META[t.name].ram ?? 8;
  }
  objNeedsArgs(t) {
    return !LIB_META[t.name].ctors.some((c) => c.params.every((p) => p.opt));
  }

  // ---------- String

  stringMethod(f, o, args, e) {
    const m = f.name;
    const s = o.c;
    const change = Object.hasOwn(CHANGE, m) && CHANGE[m];
    const own = Object.hasOwn(READ, m) && READ[m];
    if (!change && !own) {
      if (m === 'isEmpty') throw this.err(`isEmpty() is only on the ESP32 — on the Uno write: text.length() == 0`, f);
      throw this.err(`'String' has no member named '${m}'${this.didYouMean(m, STRING_METHODS)}`, f);
    }
    if (own) {
      if (m === 'isEmpty' && !target.wide) throw this.err(`isEmpty() is only on the ESP32 — on the Uno write: text.length() == 0`, f);
      return this.libCall(own.list, args, e, m, (js, a) => own.code(s, ...a));
    }
    this.dyn = true;
    if (!o.lv) {
      // a String that nobody keeps: changing it has no effect that could be seen
      if (m === 'concat') return { c: `(${s}, true)`, t: BOOL };
      return this.libCall(change.list, args, e, m, (js, a) => `(${[s, ...a].join(', ')}, undefined)`);
    }
    const p = f.arrow ? this.derefPlace(this.decay(this.expr(f.obj)), isPure(f.obj), f) : this.place(f.obj, true);
    if (p.t.c) throw this.err(`${m}() changes the String, but '${f.obj.name ?? 'this one'}' is const`, f);
    if (p.ro) throw this.err(p.ro, f);
    const store = (v, t = VOID) => ({ c: `(${p.pre}${p.set(v)}, ${t.k === 'void' ? 'undefined' : 'true'})`, t });
    if (m === 'concat') {
      if (args.length === 2 && target.wide) {
        const [b, n] = args.map((a) => this.decay(this.expr(a)));
        return store(`$.join(${p.c}, $.text(${this.convert(b, CSTR, args[0])}, ${this.convert(n, uintT(), args[1])}))`, BOOL);
      }
      this.need(args, e, 1);
      return store(`$.join(${p.c}, ${this.strOf(this.expr(args[0]), args[0])})`, BOOL);
    }
    if (m === 'reserve') {
      this.need(args, e, 1);
      return { c: `(${this.convert(this.expr(args[0]), uintT(), args[0])}, true)`, t: BOOL };
    }
    let v;
    this.libCall(change.list, args, e, m, (js, a) => (v = change.code(p.c, ...a)));
    return store(v);
  }
}

// ---------------------------------------------------------------- methods of String

const method = (text, code) => ({ list: Object.values(sigs(text))[0], code });
/** These only look at the text. s is code for the text itself. */
const READ = {
  length: method('length():uint', (s) => `${s}.length`),
  charAt: method('charAt(uint):char', (s, i) => `$.charAt(${s}, ${i})`),
  c_str: method('c_str():text', (s) => s),
  indexOf: method('indexOf(chs,uint?):int indexOf(str,uint?):int', (s, x, from) => `$.indexOf(${s}, ${x}${from ? `, ${from}` : ''})`),
  lastIndexOf: method('lastIndexOf(chs,uint?):int lastIndexOf(str,uint?):int', (s, x, from) => `$.lastIndexOf(${s}, ${x}${from ? `, ${from}` : ''})`),
  substring: method('substring(uint,uint?):String', (s, a, b) => `$.substring(${s}, ${a}${b ? `, ${b}` : ''})`),
  toInt: method('toInt():long', (s) => `$.toLong(${s})`),
  toFloat: method('toFloat():float', (s) => `$.toDouble(${s})`),
  toDouble: method('toDouble():double', (s) => `$.toDouble(${s})`),
  equals: method('equals(str):bool', (s, x) => `(${s} === ${x})`),
  equalsConstantTime: method('equalsConstantTime(str):bool', (s, x) => `(${s} === ${x})`),
  equalsIgnoreCase: method('equalsIgnoreCase(str):bool', (s, x) => `(${s}.toLowerCase() === ${x}.toLowerCase())`),
  compareTo: method('compareTo(str):int', (s, x) => `$.strcmp(${s}, ${x})`),
  startsWith: method('startsWith(str,uint?):bool', (s, x, at) => `$.startsWith(${s}, ${x}${at ? `, ${at}` : ''})`),
  endsWith: method('endsWith(str):bool', (s, x) => `${s}.endsWith(${x})`),
  isEmpty: method('isEmpty():bool', (s) => `(${s} === "")`),
  toCharArray: method('toCharArray(buf,uint,uint?)', (s, p, n, from) => `$.puts(${p}, ${from ? `${s}.slice(${from})` : s}, ${n})`),
  getBytes: method('getBytes(u8*,uint,uint?)', (s, p, n, from) => `$.puts(${p}, ${from ? `${s}.slice(${from})` : s}, ${n})`),
};
/** These change the String. The code gives the new text. */
const CHANGE = {
  concat: { list: null },
  reserve: { list: null },
  replace: method('replace(chs,chs) replace(str,str)', (s, a, b) => `$.replaceAll(${s}, ${a}, ${b})`),
  remove: method('remove(uint,uint?)', (s, i, n) => `$.remove(${s}, ${i}${n ? `, ${n}` : ''})`),
  toUpperCase: method('toUpperCase()', (s) => `${s}.toUpperCase()`),
  toLowerCase: method('toLowerCase()', (s) => `${s}.toLowerCase()`),
  trim: method('trim()', (s) => `$.trim(${s})`),
  setCharAt: method('setCharAt(uint,char)', (s, i, c) => `$.setCharAt(${s}, ${i}, ${c})`),
};
CHANGE.concat.list = CHANGE.reserve.list = sigs('concat(str)').concat;
export const STRING_METHODS = [...Object.keys(READ), ...Object.keys(CHANGE)];

// ---------------------------------------------------------------- functions

/** Descriptions → functions the generator can call. */
function table(text) {
  const out = {};
  for (const [name, list] of Object.entries(sigs(text))) {
    out[name] = (g, args, node) => g.libCall(list, args, node, name, (js, a) => `$.${js}(${a.join(', ')})`);
  }
  return out;
}
/** A macro: make(at, ...args) builds the C++ expression it stands for. */
const macro = (make) => (g, args, node, stmt) => {
  g.need(args, node, make.length - 1);
  return g.expr(make(node.at, ...args), stmt);
};
/** Math on float (Uno) or double (ESP32, unless all arguments are float). */
const math = (js, n = 1, always) => (g, args, node) => {
  g.need(args, node, n);
  const rs = args.map((a) => g.expr(a));
  rs.forEach((r, i) => g.needNum(r, args[i], `${node.f.name}()`));
  const k = always ?? (!target.wide || rs.every((r) => nk(r.t) === 'f') ? 'f' : 'd');
  const c = `${js}(${rs.map((r) => g.num(r, k)).join(', ')})`;
  return { c: k === 'f' ? `Math.fround(${c})` : c, t: T(k) };
};
const floatTest = (js) => (g, args, node) => {
  g.need(args, node, 1);
  const r = g.expr(args[0]);
  g.needNum(r, args[0], `${node.f.name}()`);
  return { c: js(g.num(r, 'd')), t: BOOL };
};
/** isDigit(c) gives a bool, the C one (isdigit) an int. */
const letterTest = (what, isC) => (g, args, node) => {
  g.need(args, node, 1);
  const r = g.expr(args[0]);
  if (isCharPtr(g.decay(r).t) || r.t.k === 'String') throw g.err(`${node.f.name}() looks at one character, not at a text — use text[0]`, args[0]);
  const c = `$.is.${what}(${g.convert(r, intT(), args[0])})`;
  return isC ? { c: `(+${c})`, t: intT() } : { c, t: BOOL };
};
/** Reads something from PROGMEM: on the board that needs a special instruction. */
const flashRead = (type) => (g, args, node) => {
  g.need(args, node, 1);
  const r = g.decay(g.expr(args[0]));
  if (!isPtr(r.t)) throw g.err(`${node.f.name}() needs an address: ${node.f.name}(&table[i])`, args[0]);
  const t = r.t.to;
  // a table of texts: the "word" that is read is a pointer
  if (isPtr(t) || (type.k === 'ptr' && t.k === 'arr')) return g.read(g.derefPlace(r, isPure(args[0]), node));
  if (type.k === 'ptr') throw g.err(`${node.f.name}() needs the address of a pointer`, args[0]);
  return g.expr({ k: 'deref', a: cast(ptr(constOf(type)), args[0], node.at), at: node.at });
};
/** Does nothing here, whatever it gets. */
const nothing = () => ({ c: 'undefined', t: VOID });
const flashText = (g, args, node) => {
  if (args.length !== 1 || args[0].k !== 'str') throw g.err(`${node.f.name}() takes a text in quotes: ${node.f.name}("...")`, node);
  const was = g.flash;
  g.flash = true; // it stays in flash memory
  const r = g.expr(args[0]);
  g.flash = was;
  return g.decay(r);
};
/** min() and max() of the ESP32 want two values of the same type. */
const sameTypes = (js) => (g, args, node) => {
  g.need(args, node, 2);
  const [a, b] = args.map((x) => g.expr(x));
  g.needNum(a, args[0], `${node.f.name}()`);
  g.needNum(b, args[1], `${node.f.name}()`);
  if (!same(a.t, b.t)) {
    const name = typeName(plain(a.t));
    throw g.err(`${node.f.name}() needs two values of the same type on the ESP32, but these are '${name}' and '${typeName(plain(b.t))}' — convert one: (${name})value`, node);
  }
  const k = nk(a.t);
  if (a.cv !== undefined && b.cv !== undefined) return lit(js === 'Math.min' ? Math.min(a.cv, b.cv) : Math.max(a.cv, b.cv), plain(a.t));
  return { c: k === 'bool' ? `!!${js}(+${a.c}, +${b.c})` : `${js}(${a.c}, ${b.c})`, t: plain(a.t) };
};
const pointers = (g, args) => args.map((a) => {
  const r = g.decay(g.expr(a));
  if (!isPtr(r.t)) throw g.err(`sscanf() needs the address of a variable here — write & before it`, a);
  return r.c;
});

const COMMON = {
  ...table(`
    pinMode(u8,u8)=mode digitalWrite(u8,u8) analogWrite(u8,int) *delay(ulong) *delayMicroseconds(uint) millis():ulong micros():ulong
    tone(u8,uint,ulong?) noTone(u8) *pulseIn(u8,u8,ulong?):ulong *pulseInLong(u8,u8,ulong?):ulong=pulseIn
    shiftOut(u8,u8,u8,u8) shiftIn(u8,u8,u8):u8 map(long,long,long,long,long):long random():long random(long):long random(long,long):long randomSeed(ulong)
    attachInterrupt(u8,fn,int)=attach detachInterrupt(u8)=detach digitalPinToInterrupt(u8):int=pinToInterrupt
    interrupts() noInterrupts() sei()=interrupts cli()=noInterrupts yield()=nop makeWord(uint):u16 *exit(int)
    toupper(int):int tolower(int):int toUpperCase(int):int=toupper toLowerCase(int):int=tolower
    rand():int srand(uint) labs(long):long

    strcmp(text,text):int strncmp(text,text,uint):int=strcmp strcasecmp(text,text):int strncasecmp(text,text,uint):int=strcasecmp strcoll(text,text):int=strcmp
    strcpy(buf,text):buf=puts strncpy(buf,text,uint):buf strcat(buf,text):buf strncat(buf,text,uint):buf=strcat
    strlcpy(buf,text,uint):uint strlcat(buf,text,uint):uint strchr(cchar*,int):buf strrchr(cchar*,int):buf strstr(cchar*,text):buf strpbrk(cchar*,text):buf
    strspn(text,text):uint strcspn(text,text):uint strtok(buf,text):buf strtok_r(buf,text,buf*):buf=strtok strdup(text):buf
    memcpy(mem,cmem,uint):mem memmove(mem,cmem,uint):mem=memcpy memset(mem,int,uint):mem memcmp(cmem,cmem,uint):int memchr(cmem,int,uint):mem
    atoi(text):int atol(text):long=toLong atof(text):double=toDouble strtol(cchar*,buf*,int):long strtoul(cchar*,buf*,int):ulong
    strtod(cchar*,buf*):double itoa(int,buf,int):buf ltoa(long,buf,int):buf=itoa utoa(uint,buf,int):buf=itoa ultoa(ulong,buf,int):buf=itoa
    _simFont(uint,uint):u8=letterColumn *_simShow(int,mem,uint)=showPixels
    _simIrOn(mem,u8,uint,uint,uint,bool)=irOn _simIrOff(mem)=irOff _simIrSeen(mem)=irSeen _simIrRaw(mem):mem=irRaw _simIrLed(int)=irLed
    dtostrf(double,int,int,buf):buf malloc(uint):mem calloc(uint,uint):mem realloc(mem,uint):mem free(mem) *qsort(mem,uint,uint,cmp)
  `),
  // the same functions with a text in PROGMEM
  ...table(`
    strcmp_P(text,text):int=strcmp strncmp_P(text,text,uint):int=strcmp strcasecmp_P(text,text):int=strcasecmp strcpy_P(buf,text):buf=puts strncpy_P(buf,text,uint):buf=strncpy
    strcat_P(buf,text):buf=strcat strlcpy_P(buf,text,uint):uint=strlcpy strstr_P(cchar*,text):buf=strstr memcpy_P(mem,cmem,uint):mem=memcpy memcmp_P(cmem,cmem,uint):int=memcmp
  `),

  // the macros of Arduino.h
  constrain: macro((at, x, low, high) => pick(bin('<', x, low, at), low, pick(bin('>', x, high, at), high, x, at), at)),
  sq: macro((at, x) => bin('*', x, x, at)),
  square: macro((at, x) => bin('*', cast(doubleT(), x, at), cast(doubleT(), x, at), at)),
  radians: macro((at, x) => bin('*', x, F(Math.PI / 180, at), at)),
  degrees: macro((at, x) => bin('*', x, F(180 / Math.PI, at), at)),
  lowByte: macro((at, x) => cast(T('u8'), bin('&', x, N(255, at), at), at)),
  highByte: macro((at, x) => cast(T('u8'), bin('>>', x, N(8, at), at), at)),
  bit: macro((at, n) => bin('<<', N(1, at, 'ul'), n, at)),
  _BV: macro((at, n) => bin('<<', N(1, at), n, at)),
  bitRead: macro((at, x, n) => bin('&', bin('>>', x, n, at), N(1, at), at)),
  bitSet: macro((at, x, n) => set('|=', x, bin('<<', N(1, at, 'ul'), n, at), at)),
  bitClear: macro((at, x, n) => set('&=', x, { k: 'un', op: '~', a: bin('<<', N(1, at, 'ul'), n, at), at }, at)),
  bitToggle: macro((at, x, n) => set('^=', x, bin('<<', N(1, at, 'ul'), n, at), at)),
  bitWrite: (g, args, node) => {
    g.need(args, node, 3);
    const v = g.cond(args[2]);
    const [a, b] = [COMMON.bitSet, COMMON.bitClear].map((f) => f(g, args.slice(0, 2), node));
    return { c: v === 'true' ? a.c : v === 'false' ? b.c : `(${v} ? ${a.c} : ${b.c})`, t: a.t };
  },
  F: flashText,
  PSTR: flashText,

  sqrt: math('Math.sqrt'), pow: math('Math.pow', 2), sin: math('Math.sin'), cos: math('Math.cos'), tan: math('Math.tan'),
  asin: math('Math.asin'), acos: math('Math.acos'), atan: math('Math.atan'), atan2: math('Math.atan2', 2),
  sinh: math('Math.sinh'), cosh: math('Math.cosh'), tanh: math('Math.tanh'),
  exp: math('Math.exp'), log: math('Math.log'), log10: math('Math.log10'), log2: math('Math.log2'), cbrt: math('Math.cbrt'),
  fabs: math('Math.abs'), floor: math('Math.floor'), ceil: math('Math.ceil'), trunc: math('Math.trunc'),
  fmod: math('$.fmod', 2), hypot: math('Math.hypot', 2), fmin: math('Math.min', 2), fmax: math('Math.max', 2),
  sqrtf: math('Math.sqrt', 1, 'f'), powf: math('Math.pow', 2, 'f'), sinf: math('Math.sin', 1, 'f'), cosf: math('Math.cos', 1, 'f'), tanf: math('Math.tan', 1, 'f'),
  atan2f: math('Math.atan2', 2, 'f'), expf: math('Math.exp', 1, 'f'), logf: math('Math.log', 1, 'f'), fabsf: math('Math.abs', 1, 'f'), floorf: math('Math.floor', 1, 'f'),
  ceilf: math('Math.ceil', 1, 'f'), fmodf: math('$.fmod', 2, 'f'), roundf: math('$.round', 1, 'f'), acosf: math('Math.acos', 1, 'f'), asinf: math('Math.asin', 1, 'f'), atanf: math('Math.atan', 1, 'f'),
  lround: (g, args, node) => {
    g.need(args, node, 1);
    const r = g.expr(args[0]);
    g.needNum(r, args[0], 'lround()');
    return { c: `($.round(${g.num(r, 'd')})|0)`, t: T('i32') };
  },
  isnan: floatTest((x) => `Number.isNaN(${x})`),
  isinf: floatTest((x) => `$.isinf(${x})`),
  isfinite: floatTest((x) => `Number.isFinite(${x})`),

  isDigit: letterTest('digit'), isAlpha: letterTest('alpha'), isAlphaNumeric: letterTest('alnum'), isSpace: letterTest('space'), isWhitespace: letterTest('blank'),
  isUpperCase: letterTest('upper'), isLowerCase: letterTest('lower'), isPunct: letterTest('punct'), isHexadecimalDigit: letterTest('xdigit'),
  isPrintable: letterTest('print'), isGraph: letterTest('graph'), isControl: letterTest('cntrl'), isAscii: letterTest('ascii'),
  isdigit: letterTest('digit', true), isalpha: letterTest('alpha', true), isalnum: letterTest('alnum', true), isspace: letterTest('space', true), isblank: letterTest('blank', true),
  isupper: letterTest('upper', true), islower: letterTest('lower', true), ispunct: letterTest('punct', true), isxdigit: letterTest('xdigit', true),
  isprint: letterTest('print', true), isgraph: letterTest('graph', true), iscntrl: letterTest('cntrl', true),
  toAscii: macro((at, c) => bin('&', c, N(127, at), at)),
  makeWord: (g, args, node) => {
    g.need(args, node, 1, 2);
    const [h, l] = args.map((a) => g.convert(g.expr(a), args.length === 2 ? T('u8') : uintT(), a));
    return { c: args.length === 2 ? `((${h}<<8)|${l})` : `(${h}&65535)`, t: target.wide ? T('u16') : uintT() };
  },

  strlen: (g, args, node) => {
    g.need(args, node, 1);
    const r = g.expr(args[0]);
    const s = g.libArg(r, 'text', args[0]);
    if (r.lit !== undefined) return lit(r.lit.split('\0')[0].length, uintT());
    return { c: `${s}.length`, t: uintT() };
  },
  strnlen: (g, args, node) => {
    g.need(args, node, 2);
    return { c: `Math.min(${g.libArg(g.expr(args[0]), 'text', args[0])}.length, ${g.convert(g.expr(args[1]), uintT(), args[1])})`, t: uintT() };
  },
  atoi: (g, args, node) => {
    g.need(args, node, 1);
    return { c: `$.toLong(${g.libArg(g.expr(args[0]), 'text', args[0])}, ${target.wide ? 32 : 16})`, t: intT() };
  },
  itoa: (g, args, node) => intoText(g, args, node, intT()),
  ltoa: (g, args, node) => intoText(g, args, node, T('i32')),
  utoa: (g, args, node) => intoText(g, args, node, uintT()),
  ultoa: (g, args, node) => intoText(g, args, node, T('u32')),
  sprintf: (g, args, node) => printInto(g, args, node, false),
  snprintf: (g, args, node) => printInto(g, args, node, true),
  vsprintf: (g, args, node) => printInto(g, args, node, false, true),
  vsnprintf: (g, args, node) => printInto(g, args, node, true, true),
  sscanf: (g, args, node) => {
    if (args.length < 3) throw g.err('sscanf(text, format, &variable, …) needs at least 3 arguments', node);
    const [s, f] = args.slice(0, 2).map((a) => g.libArg(g.expr(a), 'text', a));
    return { c: `$.sscanf(${s}, ${f}, [${pointers(g, args.slice(2)).join(', ')}])`, t: intT() };
  },
  va_start: (g, args, node) => {
    g.need(args, node, 1, 2);
    if (!g.ctx.F?.node.variadic) throw g.err('va_start() only works in a function with ... at the end of its parameters', node);
    const p = g.place(args[0]);
    return { c: `(${p.pre}${p.set('$va.copy()')}, undefined)`, t: VOID };
  },
  va_end: nothing,
  va_copy: (g, args, node) => {
    g.need(args, node, 2);
    const p = g.place(args[0]);
    return { c: `(${p.pre}${p.set(`${g.expr(args[1]).c}.copy()`)}, undefined)`, t: VOID };
  },
  va_arg: (g, args, node) => {
    const t = g.ty(node.type);
    const k = nk(t);
    const l = g.expr(args[0]).c;
    if (k && layout(t)[0] < layout(intT())[0]) throw g.err(`'${typeName(t)}' arrives as '${typeName(intT())}' in ... — write va_arg(…, ${typeName(intT())})`, node);
    if (k === 'f' && target.wide) throw g.err(`'float' arrives as 'double' in ... — write va_arg(…, double)`, node);
    if (isFloatKind(k)) return { c: `${l}.double()`, t };
    if (k === 'i64' || k === 'u64') return { c: `$.${k}(${l}.long64())`, t };
    if (k) return { c: wrapInt(`${l}.${layout(t)[0] === 4 ? 'long' : 'int'}()`, k), t };
    if (isPtr(t)) return { c: `$.vaPtr(${l})`, t };
    throw g.err(`va_arg() can't give a '${typeName(t)}'`, node);
  },
};
Object.assign(COMMON, {
  strlen_P: COMMON.strlen, sprintf_P: COMMON.sprintf, snprintf_P: COMMON.snprintf, vsnprintf_P: COMMON.vsnprintf, sscanf_P: COMMON.sscanf,
  pgm_read_byte: flashRead(T('u8')), pgm_read_word: flashRead(T('u16')), pgm_read_dword: flashRead(T('u32')), pgm_read_float: flashRead(T('f')), pgm_read_ptr: flashRead(ptr(VOID)),
  pgm_read_byte_near: flashRead(T('u8')), pgm_read_word_near: flashRead(T('u16')), pgm_read_dword_near: flashRead(T('u32')), pgm_read_float_near: flashRead(T('f')), pgm_read_ptr_near: flashRead(ptr(VOID)),
});
function intoText(g, args, node, t) {
  g.need(args, node, 3);
  const [v, p, base] = [t, ptr(CHAR), intT()].map((x, i) => g.convert(g.expr(args[i]), x, args[i]));
  return { c: `$.puts(${p}, $.itos(${v}, ${base}, ${layout(t)[0] * 8}))`, t: ptr(CHAR) };
}
function printInto(g, args, node, sized, list = false) {
  const at = sized ? 2 : 1;
  const name = node.f.name;
  if (args.length < at + 1 + (list ? 1 : 0)) throw g.err(`${name}(buffer, ${sized ? 'size, ' : ''}format, …) needs at least ${at + 1 + (list ? 1 : 0)} arguments`, node);
  const p = g.convert(g.expr(args[0]), ptr(CHAR), args[0]);
  const n = sized ? g.convert(g.expr(args[1]), uintT(), args[1]) : 'Infinity';
  const f = g.libArg(g.expr(args[at]), 'text', args[at]);
  const rest = list ? g.expr(args[at + 1]).c : args.length > at + 1 ? g.varArgs(args.slice(at + 1)) : 'undefined';
  return { c: `$.sprintf(${p}, ${n}, ${f}, ${rest})`, t: intT() };
}

const UNO = {
  ...table('digitalRead(u8):int analogRead(u8):int analogReference(u8) strupr(buf):buf strlwr(buf):buf strrev(buf):buf'),
  min: macro((at, a, b) => pick(bin('<', a, b, at), a, b, at)),
  max: macro((at, a, b) => pick(bin('>', a, b, at), a, b, at)),
  abs: macro((at, x) => pick(bin('>', x, N(0, at), at), x, { k: 'un', op: '-', a: x, at }, at)),
  round: macro((at, x) => {
    const long = T('i32');
    return pick(bin('>=', x, N(0, at), at), cast(long, bin('+', x, F(0.5, at), at), at), cast(long, bin('-', x, F(0.5, at), at), at), at);
  }),
};

const ESP32 = {
  ...table(`
    digitalRead(u8):int analogRead(u8):u16 analogReadMilliVolts(u8):u32 analogReadResolution(u8) analogSetWidth(u8)=analogReadResolution
    analogSetAttenuation(int)=nop analogSetPinAttenuation(u8,int)=nop analogWriteResolution(u8,u8) analogWriteFrequency(u8,u32)
    ledcAttach(u8,u32,u8):bool ledcAttachChannel(u8,u32,u8,u8):bool ledcWrite(u8,u32):bool ledcWriteChannel(u8,u32):bool ledcWriteTone(u8,u32):u32 ledcWriteNote(u8,int,u8):u32
    ledcRead(u8):u32 ledcReadFreq(u8):u32 ledcDetach(u8):bool ledcChangeFrequency(u8,u32,u8):u32 ledcFade(u8,u32,u32,int):bool ledcOutputInvert(u8,bool):bool=nopTrue adcAttachPin(u8):bool=nopTrue setCpuFrequencyMhz(u32):bool=nopTrue
    ledcSetup(u8,u32,u8):u32 ledcAttachPin(u8,u8) ledcDetachPin(u8)=ledcDetach
    dacWrite(u8,u8):bool dacDisable(u8):bool touchRead(u8):u16 temperatureRead():float
    esp_random():u32 esp_timer_get_time():i64 *esp_restart()=restart attachInterruptArg(u8,fnp,mem,int)=attachArg
    timerBegin(u32):mem timerEnd(mem) timerStart(mem) timerStop(mem) timerRestart(mem) timerWrite(mem,u64) timerRead(mem):u64 timerReadMicros(mem):u64 timerReadMillis(mem):u64
    timerReadSeconds(mem):double timerAttachInterrupt(mem,fn) timerDetachInterrupt(mem) timerAlarm(mem,u64,bool,u64)
    esp_sleep_enable_timer_wakeup(u64):i32=sleepTimer esp_sleep_enable_ext0_wakeup(i32,int):i32=sleepPin esp_sleep_enable_ext1_wakeup(u64,int):i32=sleepPins esp_sleep_get_wakeup_cause():i32=wakeCause
    *esp_deep_sleep_start()=deepSleep *esp_light_sleep_start():i32=lightSleep *esp_deep_sleep(u64)=deepSleepFor
    atoll(text):i64 strtof(cchar*,buf*):float=strtod
    rtc_gpio_pullup_en(i32):i32 rtc_gpio_pulldown_en(i32):i32 rtc_gpio_pullup_dis(i32):i32 rtc_gpio_pulldown_dis(i32):i32 esp_sleep_enable_ext1_wakeup_io(u64,int):i32=sleepPins
    ledcFadeWithInterrupt(u8,u32,u32,int,fn):bool=ledcFade digitalPinToAnalogChannel(u8):i32 digitalPinIsValid(u8):bool=validPin getCpuFrequencyMhz():u32 getXtalFrequencyMhz():u32 getApbFrequency():u32
    touchAttachInterrupt(u8,fn,u16)=nop touchDetachInterrupt(u8)=nop touchSetDefaultThreshold(u16)=nop touchInterruptGetLastStatus(u8):bool=nopFalse
    esp_reset_reason():i32 esp_task_wdt_init(u32,bool):i32=nopZero esp_task_wdt_add(mem):i32=nopZero esp_task_wdt_delete(mem):i32=nopZero esp_task_wdt_reset():i32=nopZero disableCore0WDT()=nop disableCore1WDT()=nop

    xTaskCreate(fnp,text,u32,mem,u32,mem*):i32 xTaskCreatePinnedToCore(fnp,text,u32,mem,u32,mem*,i32):i32=xTaskCreate xTaskCreateUniversal(fnp,text,u32,mem,u32,mem*,i32):i32=xTaskCreate
    *vTaskDelete(mem) *vTaskSuspend(mem) vTaskResume(mem) xTaskResumeFromISR(mem):i32=vTaskResume *vTaskDelayUntil(u32*,u32)=xTaskDelayUntil *xTaskDelayUntil(u32*,u32):i32
    taskYIELD()=yieldTask yield()=yieldTask xTaskGetCurrentTaskHandle():mem xTaskGetHandle(text):mem uxTaskGetNumberOfTasks():u32 uxTaskGetStackHighWaterMark(mem):u32
    uxTaskPriorityGet(mem):u32 vTaskPrioritySet(mem,u32) pcTaskGetName(mem):text eTaskGetState(mem):i32 xPortGetCoreID():i32
    xTaskNotifyGive(mem):i32 vTaskNotifyGiveFromISR(mem,i32*) *ulTaskNotifyTake(i32,u32):u32 xTaskNotify(mem,u32,i32):i32 xTaskNotifyFromISR(mem,u32,i32,i32*):i32 *xTaskNotifyWait(u32,u32,u32*,u32):i32

    xSemaphoreCreateMutex():mem xSemaphoreCreateRecursiveMutex():mem=xSemaphoreCreateMutex xSemaphoreCreateBinary():mem xSemaphoreCreateCounting(u32,u32):mem vSemaphoreDelete(mem)=nop
    *xSemaphoreTake(mem,u32):i32 xSemaphoreGive(mem):i32 *xSemaphoreTakeRecursive(mem,u32):i32 xSemaphoreGiveRecursive(mem):i32
    xSemaphoreGiveFromISR(mem,i32*):i32 xSemaphoreTakeFromISR(mem,i32*):i32 uxSemaphoreGetCount(mem):u32

    xQueueCreate(u32,u32):mem *xQueueSend(mem,cmem,u32):i32 *xQueueSendToBack(mem,cmem,u32):i32=xQueueSend *xQueueSendToFront(mem,cmem,u32):i32 xQueueOverwrite(mem,cmem):i32
    *xQueueReceive(mem,mem,u32):i32 *xQueuePeek(mem,mem,u32):i32 xQueueSendFromISR(mem,cmem,i32*):i32 xQueueSendToBackFromISR(mem,cmem,i32*):i32=xQueueSendFromISR xQueueReceiveFromISR(mem,mem,i32*):i32
    uxQueueMessagesWaiting(mem):u32 uxQueueMessagesWaitingFromISR(mem):u32=uxQueueMessagesWaiting uxQueueSpacesAvailable(mem):u32 xQueueReset(mem):i32 vQueueDelete(mem)=nop

    xEventGroupCreate():mem xEventGroupSetBits(mem,u32):u32 xEventGroupClearBits(mem,u32):u32 xEventGroupGetBits(mem):u32 *xEventGroupWaitBits(mem,u32,i32,i32,u32):u32
    xTimerCreate(text,u32,i32,mem,fnp):mem xTimerStart(mem,u32):i32 xTimerStop(mem,u32):i32 xTimerReset(mem,u32):i32=xTimerStart xTimerChangePeriod(mem,u32,u32):i32
    xTimerIsTimerActive(mem):i32 pvTimerGetTimerID(mem):mem xTimerStartFromISR(mem,i32*):i32=xTimerStart xTimerStopFromISR(mem,i32*):i32=xTimerStop
  `),
  atoll: (g, args, node) => {
    g.need(args, node, 1);
    return { c: `$.toLong(${g.libArg(g.expr(args[0]), 'text', args[0])}, 64)`, t: T('i64') };
  },
  min: sameTypes('Math.min'),
  max: sameTypes('Math.max'),
  abs: (g, args, node) => {
    g.need(args, node, 1);
    const r = g.expr(args[0]);
    g.needNum(r, args[0], 'abs()');
    const k = promote(nk(r.t));
    if (k === 'u32' || k === 'u64') throw g.err(`abs() of an '${typeName(T(k))}' is ambiguous on the ESP32: it is never negative — convert it first: abs((int)x)`, node);
    if (r.cv !== undefined) return lit(Math.abs(r.cv), T(k));
    const c = `Math.abs(${g.num(r, k)})`;
    return { c: isFloatKind(k) ? c : wrapInt(c, k), t: T(k) };
  },
  round: math('$.round'),
  printf: (g, args, node) => {
    const o = g.ident({ k: 'id', name: 'Serial', q: null, at: node.at });
    return { ...g.printCall(o, 'printf', args, node), t: intT() };
  },
  pdMS_TO_TICKS: macro((at, ms) => cast(T('u32'), ms, at)),
  vTaskDelay: (g, args, node) => {
    g.need(args, node, 1);
    return { c: `(yield* $.delay(${g.convert(g.expr(args[0]), T('u32'), args[0])}))`, t: VOID };
  },
  xTaskGetTickCount: (g, args, node) => {
    g.need(args, node, 0);
    return { c: '$.millis()', t: T('u32') };
  },
  portENTER_CRITICAL: nothing, portEXIT_CRITICAL: nothing, portENTER_CRITICAL_ISR: nothing, portEXIT_CRITICAL_ISR: nothing, portYIELD_FROM_ISR: nothing, taskENTER_CRITICAL: nothing, taskEXIT_CRITICAL: nothing, portYIELD: nothing,
  log_e: nothing, log_w: nothing, log_i: nothing, log_d: nothing, log_v: nothing, log_n: nothing,
};

const FOR = { uno: Object.assign(Object.create(null), COMMON, UNO), esp32: Object.assign(Object.create(null), COMMON, ESP32) };
/** The functions of the board the sketch is for, and the ones only the other board has. */
export const builtins = () => (target.wide ? FOR.esp32 : FOR.uno);
export const otherBuiltins = () => (target.wide ? FOR.uno : FOR.esp32);
/** Names for the editor's suggestions. */
export const functionNames = (esp32) => Object.keys(esp32 ? FOR.esp32 : FOR.uno).filter((n) => !/_P$|_near$|^(_sim|portE|taskE|log_|va_|esp_task_wdt|disableCore)/.test(n));
