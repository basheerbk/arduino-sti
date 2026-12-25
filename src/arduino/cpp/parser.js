// Tokens → syntax tree. Every node is { k: kind, at: token, … }; types are built here (types.js),
// but array sizes and template parameters stay open until the generator knows their values.
import { errAt } from './errors.js';
import { T, arr, ptr, ref, fnT, cls, constOf, target } from './types.js';

const WORDS = new Set(['void', 'bool', 'char', 'int', 'short', 'long', 'unsigned', 'signed', 'float', 'double', 'auto']);
const PREFIX = new Set([
  'const', 'constexpr', 'static', 'volatile', 'register', 'inline', '__inline__', 'extern', 'mutable', 'typename', 'thread_local', 'struct', 'class', 'union', 'enum',
  'PROGMEM', 'RTC_DATA_ATTR', '__attribute__', 'alignas', 'virtual', 'explicit', 'decltype',
]);
const RESERVED = new Set([
  ...WORDS, 'const', 'constexpr', 'static', 'volatile', 'register', 'inline', 'extern', 'mutable', 'struct', 'class', 'union', 'enum', 'typedef', 'using', 'namespace', 'template',
  'typename', 'virtual', 'explicit', 'public', 'private', 'protected', 'friend', 'operator', 'new', 'delete', 'this', 'nullptr', 'true', 'false', 'if', 'else', 'for', 'while', 'do',
  'switch', 'case', 'default', 'break', 'continue', 'return', 'goto', 'try', 'catch', 'throw', 'sizeof', 'static_cast', 'reinterpret_cast', 'const_cast', 'dynamic_cast', 'decltype',
  'noexcept', 'static_assert', 'asm',
]);
const STD_TYPES = new Set(['size_t', 'int8_t', 'uint8_t', 'int16_t', 'uint16_t', 'int32_t', 'uint32_t', 'int64_t', 'uint64_t']);
const UNSUPPORTED = { __proto__: null, goto: 'goto', try: 'exceptions', catch: 'exceptions', throw: 'exceptions', dynamic_cast: 'dynamic_cast', co_await: 'coroutines', asm: 'assembly code', __asm__: 'assembly code' };
const CASTS = new Set(['static_cast', 'reinterpret_cast', 'const_cast']);
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']].map((l) => new Set(l));
const AFTER_TYPE = new Set(['*', '&', '&&', ')', '>', ',', '[', '>>', '...']);

let ids = 0;
/** Can <…> follow this type? Inside a class template, its own name can stand alone or have them. */
const takesArgs = (t) => t.k === 'tmpl' || t.k === 'stdfn' || (t.k === 'cls' && !!t.d.tparams);
const newClass = (kind, name, at) => ({ id: ++ids, name, kind, base: null, members: [], types: new Map(), defined: false, friends: false, packed: false, tparams: null, at });

/** Puts x where the hole is: how "(*name)(int)" is read from the inside out. */
function fill(t, x) {
  switch (t.k) {
    case 'hole': return x;
    case 'ptr': return t.c ? constOf(ptr(fill(t.to, x))) : ptr(fill(t.to, x));
    case 'ref': return ref(fill(t.to, x), t.rv);
    case 'arr': return arr(fill(t.of, x), t.n);
    case 'fn': return fnT(fill(t.ret, x), t.params, t.variadic);
  }
  return t;
}

export class Parser {
  /** @param env { types: Map(name → type), missing(name) → message or null, stdFunction(name) } */
  constructor(toks, env) {
    this.toks = toks;
    this.p = 0;
    this.env = env;
    this.scopes = [new Map(env.types)];
    this.items = [];
    this.namespaces = new Set();
    this.templates = new Set(); // names of function templates
    this.open = 0; // namespace and extern "C" blocks being read
    this.pre = null; // enums found inside the statement being read
    this.noGt = 0; // > ends a template argument
    this.inTemplate = false; // reading a template: classes in it are made anew for every use
    const last = toks[toks.length - 1];
    this.eof = { t: 'eof', v: '<end of file>', line: last?.line ?? 1, col: 1, f: last?.f ?? 0 };
  }

  // ---------- tokens

  peek(o = 0) {
    return this.toks[this.p + o] ?? this.eof;
  }
  next() {
    return this.toks[this.p++] ?? this.eof;
  }
  is(v, o = 0) {
    const t = this.toks[this.p + o];
    return !!t && (t.t === 'op' || t.t === 'id') && t.v === v;
  }
  accept(v) {
    return this.is(v) ? this.next() : null;
  }
  err(msg, tok = this.peek()) {
    return errAt(msg, tok);
  }
  expect(v) {
    if (this.is(v)) return this.next();
    const tok = this.peek();
    if (v === ';' || v === ')' || v === ']') {
      // gcc points at the end of the previous token for a missing ';'
      const prev = this.toks[this.p - 1] ?? tok;
      throw errAt(`expected '${v}' before '${this.show(tok)}'`, { ...prev, col: prev.col + String(prev.raw ?? prev.v ?? '').length });
    }
    throw this.err(`expected '${v}' before '${this.show(tok)}'`);
  }
  show(tok) {
    return tok.raw ?? tok.v;
  }
  /** Takes one > off, also when it is the first half of >>. */
  closeAngle() {
    if (this.is('>>')) {
      const t = this.toks[this.p];
      this.toks.splice(this.p, 1, { ...t, v: '>' }, { ...t, v: '>', col: t.col + 1 });
    }
    this.expect('>');
  }
  ident(what = 'identifier') {
    const t = this.peek();
    if (t.t !== 'id') throw this.err(`expected ${what} before '${this.show(t)}'`);
    if (UNSUPPORTED[t.v]) throw this.err(`${UNSUPPORTED[t.v]} isn't supported in the simulator`);
    if (RESERVED.has(t.v)) throw this.err(`'${t.v}' is a reserved word in C++, so it can't be used as a name here`);
    return this.next().v;
  }
  /** Skips a balanced ( … ). */
  skipParens() {
    this.expect('(');
    for (let depth = 1; depth; ) {
      const t = this.next();
      if (t.t === 'eof') throw this.err(`expected ')' at end of input`);
      if (t.t === 'op') depth += t.v === '(' ? 1 : t.v === ')' ? -1 : 0;
    }
  }
  skipAttributes() {
    while (this.is('[') && this.is('[', 1)) {
      while (!(this.is(']') && this.is(']', 1))) if (this.next().t === 'eof') throw this.err(`expected ']]'`);
      this.p += 2;
    }
  }

  // ---------- type names

  push() {
    this.scopes.push(new Map());
  }
  pop() {
    this.scopes.pop();
  }
  /** Makes the type names of a class (and what it inherits) visible. Returns how many scopes to pop. */
  pushClass(d) {
    const chain = [];
    for (let x = d; x; x = x.base?.k === 'cls' ? x.base.d : null) chain.unshift(x.types);
    this.scopes.push(...chain);
    return chain.length;
  }
  lookupType(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(name)) return this.scopes[i].get(name);
    return null;
  }
  /** A variable may have the same name as a type (byte word = 5;): from here on it is the variable. */
  hide(name) {
    if (name && this.lookupType(name)) this.scopes[this.scopes.length - 1].set(name, null);
  }
  nestedType(t, name) {
    for (let d = t.k === 'cls' || t.k === 'tmpl' ? t.d : null; d; d = d.base?.k === 'cls' ? d.base.d : null) {
      if (name !== d.name && d.types.get(name)) return d.types.get(name);
    }
    return null;
  }
  /** Is there a type name at offset o? → { t, n: tokens it takes } without template arguments. */
  typeAt(o) {
    let i = o;
    while (this.is('::', i) || (this.is('::', i + 1) && this.peek(i).t === 'id' && (this.namespaces.has(this.peek(i).v) || this.peek(i).v === 'std'))) {
      const std = this.is('std', i);
      i += this.is('::', i) ? 1 : 2;
      if (std) {
        const name = this.peek(i).v;
        if (name === 'function') return { t: { k: 'stdfn' }, n: i - o + 1 };
        if (STD_TYPES.has(name)) return { t: this.lookupType(name), n: i - o + 1 };
        if (this.env.stdFunction(name)) return null;
        throw this.err(`std::${name} isn't supported in the simulator${name === 'string' ? ' — use String' : name === 'vector' ? ' — use an array' : ''}`, this.peek(i));
      }
    }
    const tok = this.peek(i);
    if (tok.t !== 'id') return null;
    let t = this.lookupType(tok.v);
    if (!t) return null;
    i++;
    while (this.is('::', i) && this.peek(i + 1).t === 'id') {
      const inner = this.nestedType(t, this.peek(i + 1).v);
      if (!inner) return { t, n: i - o, scope: true };
      t = inner;
      i += 2;
    }
    return { t, n: i - o };
  }
  /** Does a type begin at offset o (as in a declaration, a cast or sizeof)? */
  typeAhead(o = 0) {
    const t = this.peek(o);
    if (t.t !== 'id' && t.v !== '::') return false;
    if (WORDS.has(t.v)) {
      if (this.is('(', o + 1)) return this.is('*', o + 2) || this.is('&', o + 2);
      return !this.is('{', o + 1);
    }
    if (PREFIX.has(t.v)) return true;
    const ty = this.typeAt(o);
    if (!ty) {
      if (t.t === 'id' && this.peek(o + 1).t === 'id' && this.lookupType(t.v) !== null) return false;
      const missing = t.t === 'id' && (this.peek(o + 1).t === 'id' || this.is('*', o + 1) || this.is('::', o + 1)) && this.env.missing(t.v);
      if (missing) throw this.err(missing, t);
      return false;
    }
    if (ty.scope) return false;
    const n = this.peek(o + ty.n);
    if (n.t === 'id') return true;
    if (n.t !== 'op') return n.t === 'eof';
    if (n.v === '(') return this.is('*', o + ty.n + 1) || (this.is('&', o + ty.n + 1) && this.peek(o + ty.n + 2).t === 'id' && this.is(')', o + ty.n + 3));
    if (n.v === '<') return takesArgs(ty.t);
    return AFTER_TYPE.has(n.v);
  }
  /** Reads a type name (with its template arguments), or returns null. */
  typeName() {
    const ty = this.typeAt(0);
    if (!ty || ty.scope) return null;
    this.p += ty.n;
    let t = ty.t;
    if (t.k === 'stdfn') {
      this.expect('<');
      const f = this.typeId({ fn: true });
      this.closeAngle();
      if (f.k !== 'fn') throw this.err('std::function needs a function type, for example std::function<void(int)>');
      return f;
    }
    if (t.k === 'tmpl' || (takesArgs(t) && this.is('<'))) {
      if (!this.is('<')) throw this.err(`'${t.d.name}' is a template: write ${t.d.name}<...>`);
      t = { k: 'tcls', d: t.d, args: this.templateArgs(), dep: true };
      while (this.is('::') && this.nestedType(t, this.peek(1).v)) {
        t = this.nestedType(t, this.peek(1).v);
        this.p += 2;
      }
    }
    return t;
  }
  /** Does this '<' begin the arguments of a call, as in big<3>(x)? (In 'big < 3' it compares.) */
  argsAhead() {
    for (let i = 1, depth = 0; ; i++) {
      const { t, v } = this.peek(i);
      if (t === 'eof') return false;
      if (t !== 'op') continue;
      if (v === '(' || v === '[') depth++;
      else if (v === ')' || v === ']') {
        if (--depth < 0) return false;
      } else if (v === '>' && !depth) return this.is('(', i + 1);
      else if (v === ';' || v === '{' || v === '&&' || v === '||') return false;
    }
  }
  templateArgs() {
    this.expect('<');
    const args = [];
    this.noGt++;
    while (!this.is('>') && !this.is('>>')) {
      args.push(this.typeAhead() ? { t: this.typeId({ fn: true }) } : { e: this.parseBin(7) });
      if (!this.accept(',')) break;
    }
    this.noGt--;
    this.closeAngle();
    return args;
  }

  // ---------- declarations

  /** What stands before the name: "static const unsigned long" → { t, isStatic, … } */
  declSpec() {
    const at = this.peek();
    const s = { t: null, at };
    let uns = false, sgn = false, longs = 0, short = false, word = null, base = null, isConst = false;
    for (;;) {
      this.skipAttributes();
      const tok = this.peek();
      if (tok.t !== 'id' && !(tok.v === '::' && !base && !word)) break;
      const v = tok.v;
      if (v === 'const' || v === 'constexpr') {
        isConst = true;
        if (v === 'constexpr') s.isConstexpr = true;
      } else if (v === 'static') s.isStatic = true;
      else if (v === 'extern') s.isExtern = true;
      else if (v === 'PROGMEM') s.progmem = true;
      else if (v === 'RTC_DATA_ATTR') s.rtc = true;
      else if (v === 'mutable') s.mutable = true;
      else if (v === 'virtual') s.virtual = true;
      else if (v === 'explicit' || v === 'volatile' || v === 'register' || v === 'inline' || v === '__inline__' || v === 'typename' || v === 'thread_local') {
        // makes no difference here
      } else if (v === '__attribute__' || v === 'alignas') {
        this.next();
        this.skipParens();
        continue;
      } else if (v === 'decltype') throw this.err(`decltype isn't supported in the simulator`);
      else if (v === 'unsigned') uns = true;
      else if (v === 'signed') sgn = true;
      else if (v === 'long') longs++;
      else if (v === 'short') short = true;
      else if (base) break;
      else if (v === 'struct' || v === 'class' || v === 'union') {
        base = this.classSpec();
        continue;
      } else if (v === 'enum') {
        base = this.enumSpec();
        continue;
      } else if (WORDS.has(v)) {
        if (word) break;
        word = v;
      } else if (!word && !uns && !sgn && !longs && !short) {
        base = this.typeName();
        if (!base) break;
        continue;
      } else break;
      this.next();
    }
    let t = base;
    if (!t) {
      const int = (u) => T(longs > 1 ? (u ? 'u64' : 'i64') : longs || (target.wide && !short) ? (u ? 'u32' : 'i32') : u ? 'u16' : 'i16');
      if (word === 'char') t = T(uns ? 'u8' : sgn ? 'i8' : 'char');
      else if (word === 'double') t = T(target.wide ? 'd' : 'f');
      else if (word === 'float') t = T('f');
      else if (word && word !== 'int') t = T(word);
      else if (word || uns || sgn || longs || short) t = int(uns);
      else throw this.err(`expected a type before '${this.show(at)}'`, at);
    }
    s.t = isConst ? constOf(t) : t;
    s.isConst = isConst;
    return s;
  }

  classSpec() {
    const kw = this.next();
    let packed = false;
    const attrs = () => {
      while (this.is('__attribute__')) {
        this.next();
        const from = this.p;
        this.skipParens();
        packed ||= this.toks.slice(from, this.p).some((x) => /packed/.test(x.v));
      }
      this.skipAttributes();
    };
    attrs();
    const at = this.peek().t === 'id' ? this.peek() : kw;
    const name = this.peek().t === 'id' && !this.is('::', 1) ? this.ident(`${kw.v} name`) : null;
    if (!name && !this.is('{')) {
      const t = this.typeName();
      if (t) return t;
    }
    if (this.is('final')) this.next();
    const here = this.scopes[this.scopes.length - 1];
    if (!this.is('{') && !(this.is(':') && name)) {
      const t = name && this.lookupType(name);
      if (t) return t;
      if (!name) throw this.err(`expected a name after '${kw.v}'`);
      const d = newClass(kw.v, name, at);
      d.inT = this.inTemplate && !this.tparams;
      here.set(name, cls(d));
      return cls(d);
    }
    const old = name ? here.get(name) : null;
    let d;
    if (old?.k === 'cls' && !old.d.defined) d = old.d;
    else if (old) throw errAt(`redefinition of '${kw.v} ${name}'`, at);
    else d = newClass(kw.v, name, at);
    d.inT = this.inTemplate && !this.tparams;
    d.kind = kw.v;
    d.at = at;
    d.packed = packed;
    if (this.tparams) {
      d.tparams = this.tparams;
      d.type = undefined;
      this.tparams = null;
      here.set(name, { k: 'tmpl', d });
    } else if (name) here.set(name, cls(d));
    if (name) d.types.set(name, cls(d));
    if (this.accept(':')) {
      for (let i = 0; ; i++) {
        while (['public', 'private', 'protected', 'virtual'].includes(this.peek().v)) this.next();
        const tok = this.peek();
        const b = this.typeName();
        if (!b) throw this.err(`expected a class name before '${this.show(tok)}'`, tok);
        if (i) throw errAt(`classes with more than one base class aren't supported in the simulator`, tok);
        d.base = b;
        if (!this.accept(',')) break;
      }
    }
    this.classBody(d);
    d.defined = true;
    attrs();
    d.packed ||= packed;
    this.items.push({ k: 'class', d, at });
    return cls(d);
  }

  classBody(d) {
    const open = this.expect('{');
    const saved = { pre: this.pre, tparams: this.tparams, noGt: this.noGt };
    this.pre = [];
    this.tparams = null;
    this.noGt = 0;
    const n = this.pushClass(d);
    let access = d.kind === 'class' ? 'private' : 'public';
    while (!this.is('}')) {
      const tok = this.peek();
      if (tok.t === 'eof') throw errAt(`expected '}' at end of input (a '{' on line ${open.line} is never closed)`, this.eof);
      if (this.accept(';')) continue;
      if (['public', 'private', 'protected'].includes(tok.v) && this.is(':', 1)) {
        access = tok.v;
        this.p += 2;
        continue;
      }
      if (tok.v === 'friend') {
        d.friends = true;
        while (!this.is(';') && !this.is('{')) if (this.next().t === 'eof') throw this.err(`expected ';'`);
        if (this.is('{')) throw errAt(`write the body of a friend function outside the ${d.kind}`, tok);
        continue;
      }
      if (tok.v === 'using') (d.usings ??= new Set()).add(this.usingDecl());
      else if (tok.v === 'typedef') this.typedefDecl();
      else if (tok.v === 'static_assert') this.staticAssert();
      else if (tok.v === 'template') {
        const tparams = this.templateParams();
        this.member(d, access, tparams);
        this.pop();
      } else this.member(d, access, null);
      for (const e of this.pre) d.members.push({ k: 'enum', d: e.d, at: e.at });
      this.pre = [];
    }
    this.next();
    for (let i = 0; i < n; i++) this.pop();
    Object.assign(this, saved);
  }

  member(d, access, tparams) {
    const from = this.p;
    const flags = {};
    while (['virtual', 'explicit', 'inline', 'constexpr', '__inline__'].includes(this.peek().v)) flags[this.next().v] = true;
    const tok = this.peek();
    const isCtor = tok.v === d.name && this.is('(', 1);
    if (isCtor || this.is('~') || tok.v === 'operator') {
      const node = this.special(d, isCtor ? 'ctor' : this.is('~') ? 'dtor' : 'conv');
      Object.assign(node, { access, tparams, virtual: !!flags.virtual, explicit: !!flags.explicit });
      d.members.push({ k: node.kind === 'conv' ? 'method' : node.kind, fn: node, access, at: tok });
      return;
    }
    this.p = from;
    if (!this.typeAhead()) {
      if (tok.t === 'id' && this.is('(', 1)) throw this.err(`expected a return type before '${tok.v}' (for example: void ${tok.v}(...))`);
      if (tok.t === 'id' && this.peek(1).t === 'id') throw this.err(`'${tok.v}' does not name a type`);
      throw this.err(`expected a member declaration before '${this.show(tok)}'`);
    }
    const spec = this.declSpec();
    if (this.accept(';')) {
      // an unnamed struct or union inside: its members belong to the outer one
      if (spec.t.k === 'cls' && !spec.t.d.name) d.members.push({ k: 'field', name: null, t: spec.t, access, at: spec.at });
      return;
    }
    for (;;) {
      const dc = this.declarator(spec.t, { bits: true });
      if (this.is('(') && !dc.inner) {
        const fn = this.functionRest(spec, dc, d);
        Object.assign(fn, { access, tparams, isStatic: spec.isStatic, virtual: !!spec.virtual || fn.override });
        d.members.push({ k: 'method', fn, access, at: dc.at });
        if (!this.is(',')) return;
      } else {
        const m = { k: spec.isStatic ? 'static' : 'field', name: dc.name, t: dc.t, access, mutable: spec.mutable, at: dc.at };
        if (this.accept(':')) m.bits = this.parseCond();
        while (this.is('__attribute__')) {
          this.next();
          this.skipParens();
        }
        this.initializer(m);
        if (m.args) throw errAt(`give '${dc.name}' its first value with = or { }`, dc.at);
        d.members.push(m);
      }
      if (!this.accept(',')) break;
    }
    this.expect(';');
  }

  /** Constructor, destructor or conversion operator, from its name on. q: written outside the class. */
  special(d, kind) {
    const at = this.peek();
    const n = this.pushClass(d);
    let name = at.v;
    let ret = T('void');
    if (kind === 'dtor') {
      this.next();
      name = '~' + this.next().v;
    } else if (kind === 'conv') {
      this.next();
      ret = this.typeId({ noFn: true });
      name = 'operator()';
      if (!this.is('(')) throw this.err(`expected '(' after the operator`);
    } else this.next();
    this.push();
    const { params, variadic } = this.params();
    const node = { k: 'func', kind, name: kind === 'conv' ? 'operator type' : name, d, ret, params, variadic, inits: null, body: null, at };
    this.functionTail(node, kind === 'ctor');
    this.pop();
    for (let i = 0; i < n; i++) this.pop();
    return node;
  }

  enumSpec() {
    const kw = this.next();
    const scoped = !!(this.accept('class') || this.accept('struct'));
    const at = this.peek().t === 'id' ? this.peek() : kw;
    const name = this.peek().t === 'id' ? this.ident('enum name') : null;
    let under = null;
    if (this.accept(':')) under = this.declSpec().t.k;
    if (!this.is('{')) {
      const t = name && this.lookupType(name);
      if (t) return t;
      if (name && under) {
        const fwd = { k: 'enum', d: { id: ++ids, name, scoped, under, members: [], at } };
        this.scopes[this.scopes.length - 1].set(name, fwd);
        return fwd;
      }
      throw this.err(`'enum ${name ?? ''}' has not been declared`, at);
    }
    this.next();
    const here = this.scopes[this.scopes.length - 1];
    const old = name ? here.get(name) : null;
    if (old && !(old.k === 'enum' && !old.d.members.length)) throw errAt(`redefinition of 'enum ${name}'`, at);
    const d = old?.d ?? { id: ++ids, name, scoped, under, members: [], at };
    while (!this.is('}')) {
      const tok = this.peek();
      const id = this.ident('enumerator');
      const value = this.accept('=') ? this.parseCond() : null;
      d.members.push({ name: id, value, at: tok });
      if (!this.accept(',')) break;
    }
    this.expect('}');
    const t = old ?? { k: 'enum', d };
    if (name) here.set(name, t);
    const node = { k: 'enum', d, at };
    if (this.pre) this.pre.push(node);
    else this.items.push(node);
    return t;
  }

  /** The name part of a declarator: name, Class::name or operator+ */
  declName() {
    let q = null;
    for (;;) {
      if (this.is('::')) this.next();
      const tok = this.peek();
      if (tok.t === 'id' && this.is('::', 1) && this.namespaces.has(tok.v)) {
        this.p += 2;
        continue;
      }
      const t = tok.t === 'id' ? this.lookupType(tok.v) : null;
      const inner = q ? this.nestedType(cls(q), tok.v) : t;
      if (inner && (inner.k === 'cls' || inner.k === 'tmpl')) {
        if (this.is('::', 1)) {
          q = inner.d;
          this.p += 2;
          continue;
        }
        if (inner.k === 'tmpl' && this.is('<', 1)) {
          const from = this.p;
          this.next();
          this.templateArgs();
          if (this.accept('::')) {
            q = inner.d;
            continue;
          }
          this.p = from;
        }
      }
      break;
    }
    const at = this.peek();
    if (at.v === 'operator') return { name: this.operatorName(), q, at };
    if (q && at.v === '~') throw this.err(`expected a name before '~'`);
    return { name: this.ident(), q, at };
  }
  operatorName() {
    this.next();
    const t = this.next();
    if (t.t === 'op') {
      if (t.v === '(' || t.v === '[') {
        this.expect(t.v === '(' ? ')' : ']');
        return t.v === '(' ? 'operator()' : 'operator[]';
      }
      return `operator${t.v}`;
    }
    throw errAt(`operator ${t.v} can't be redefined in the simulator`, t);
  }

  /** Reads "*name[3]", "&name", "(*name)(int)" on top of a type → { name, t, at, q, inner } */
  declarator(base, opt = {}) {
    let t = base;
    for (;;) {
      if (this.accept('*')) {
        t = ptr(t);
        while (['const', 'volatile', '__restrict__', '__restrict', 'restrict'].includes(this.peek().v)) if (this.next().v === 'const') t = constOf(t);
      } else if (this.is('&') || this.is('&&')) {
        t = ref(t, this.next().v === '&&');
        while (this.accept('const'));
      } else break;
    }
    let r = { name: null, q: null, at: this.peek(), inner: false };
    let inside = null;
    if (this.is('(') && (this.is('*', 1) || this.is('&', 1))) {
      this.next();
      const sub = this.declarator({ k: 'hole' }, opt);
      this.expect(')');
      inside = sub.t;
      r = { ...sub, inner: true };
    } else if (this.is('(') && this.peek(1).t === 'id' && this.is('::', 2) && this.is('*', 3)) {
      throw this.err(`pointers to member functions aren't supported in the simulator`);
    } else if (!opt.abstract || (this.peek().t === 'id' && !RESERVED.has(this.peek().v))) r = { ...this.declName(), inner: false };
    const dims = [];
    while (this.is('[') && !this.is('[', 1)) {
      this.next();
      dims.push(this.is(']') ? null : this.parseExpr());
      this.expect(']');
    }
    if (!dims.length && this.is('(') && (inside || (opt.fn && !r.name))) {
      this.push();
      const { params, variadic } = this.params();
      this.pop();
      t = fnT(t, params.map((p) => p.t), variadic);
    }
    for (let i = dims.length - 1; i >= 0; i--) t = arr(t, dims[i]);
    r.t = inside ? fill(inside, t) : t;
    return r;
  }
  /** A type on its own, as in a cast. */
  typeId(opt = {}) {
    const spec = this.declSpec();
    return this.declarator(spec.t, { abstract: true, fn: !!opt.fn }).t;
  }

  /** At "(": does it hold parameters (int a, …) or values? */
  paramsAhead(o = 0) {
    if (this.is(')', o + 1) || this.is('...', o + 1)) return true;
    const [a, b] = [this.peek(o + 1), this.peek(o + 2)];
    if (a.t === 'id' && b.t === 'id' && !RESERVED.has(a.v)) return true; // "Thing x", also when Thing is unknown
    return this.typeAhead(o + 1);
  }
  params() {
    this.expect('(');
    const params = [];
    let variadic = false;
    if (this.is('void') && this.is(')', 1)) this.next();
    while (!this.is(')')) {
      if (this.accept('...')) {
        variadic = true;
        break;
      }
      const tok = this.peek();
      if (!this.typeAhead()) {
        const named = this.peek(1).t === 'id' || ((this.is('*', 1) || this.is('&', 1)) && this.peek(2).t === 'id');
        if (tok.t === 'id' && !RESERVED.has(tok.v)) throw this.err(named ? `'${tok.v}' does not name a type` : `parameter '${tok.v}' needs a type, for example: int ${tok.v}`);
        throw this.err(`expected a parameter before '${this.show(tok)}'`);
      }
      const spec = this.declSpec();
      const dc = this.declarator(spec.t, { abstract: true, fn: true });
      const def = this.accept('=') ? (this.is('{') ? this.initList() : this.parseAssign()) : null;
      this.hide(dc.name);
      params.push({ name: dc.name, t: dc.t.k === 'arr' ? ptr(dc.t.of) : dc.t, def, at: dc.at });
      if (!this.accept(',')) break;
    }
    this.expect(')');
    return { params, variadic };
  }

  /** After the name of a function: parameters, qualifiers and the body (or ';' for a prototype). */
  functionRest(spec, dc, d) {
    const n = d ? this.pushClass(d) : 0;
    this.push();
    const { params, variadic } = this.params();
    const node = { k: 'func', kind: 'fn', name: dc.name, d, ret: dc.t, params, variadic, inits: null, body: null, at: dc.at };
    if (this.inTemplate && !d) this.templates.add(dc.name); // it can call itself
    this.functionTail(node, false);
    this.pop();
    for (let i = 0; i < n; i++) this.pop();
    return node;
  }
  functionTail(node, ctor) {
    for (;;) {
      const v = this.peek().v;
      if (v === 'const') node.isConst = true;
      else if (v === 'override') node.override = true;
      else if (v === 'noexcept' || v === '__attribute__') {
        this.next();
        if (this.is('(')) this.skipParens();
        continue;
      } else if (v === '->') {
        this.next();
        node.ret = this.typeId();
        continue;
      } else if (!(v === 'volatile' || v === 'final' || ((v === '&' || v === '&&') && this.peek().t === 'op'))) break;
      this.next();
    }
    if (this.is('=')) {
      const w = this.peek(1);
      this.p += 2;
      if (w.v === 'default') node.isDefault = true;
      else if (w.v === 'delete') node.isDeleted = true;
      else if (w.t === 'num' && w.v === 0) node.pure = true;
      else throw errAt(`expected 0, default or delete after '='`, w);
      this.expect(';');
      return;
    }
    if (ctor && this.accept(':')) {
      node.inits = [];
      do {
        const at = this.peek();
        const t = this.typeAhead() || this.is('<', 1) || (this.lookupType(at.v) && !this.is('(', 1) && !this.is('{', 1)) ? this.typeName() : null;
        const name = t ? null : this.ident('member name');
        const init = { name, t, at };
        if (this.is('{')) init.init = this.initList();
        else {
          this.expect('(');
          init.args = this.args();
        }
        node.inits.push(init);
      } while (this.accept(','));
    }
    if (this.is('{')) {
      const saved = [this.pre, this.noGt];
      this.pre = [];
      this.noGt = 0;
      node.body = this.block();
      [this.pre, this.noGt] = saved;
      return;
    }
    if (node.inits || !this.is(';')) {
      if (this.is(',')) return;
      throw this.err(`expected '{' to start the body of ${node.name}()`);
    }
    this.next();
  }

  /** "= value", "{ … }" or "(arguments)" after a declared name. */
  initializer(d) {
    if (this.accept('=')) d.init = this.is('{') ? this.initList() : this.parseAssign();
    else if (this.is('{')) d.init = Object.assign(this.initList(), { direct: true });
    else if (this.is('(')) {
      this.next();
      d.args = this.args();
    }
  }
  initList() {
    const at = this.expect('{');
    const items = [];
    const saved = this.noGt;
    this.noGt = 0;
    while (!this.is('}')) {
      let name = null;
      if (this.is('.') && this.peek(1).t === 'id' && (this.is('=', 2) || this.is('{', 2))) {
        name = this.peek(1).v;
        this.p += 2;
        this.accept('=');
      } else if (this.peek().t === 'id' && this.is(':', 1)) {
        name = this.next().v;
        this.next();
      } else if (this.is('[') && this.peek(1).t === 'num' && this.is(']', 2) && this.is('=', 3)) throw this.err('give the values of an array in order');
      const item = this.is('{') ? this.initList() : this.parseAssign();
      items.push(name === null ? item : { k: 'named', name, e: item, at: item.at });
      if (!this.accept(',')) break;
    }
    this.expect('}');
    this.noGt = saved;
    return { k: 'initlist', items, at };
  }

  /** The rest of "type a = 1, *b, c[3];" from the first name on. */
  declarators(spec, first, local) {
    const list = [];
    let dc = first;
    for (;;) {
      while (this.is('PROGMEM') || this.is('__attribute__')) {
        if (this.next().v === 'PROGMEM') spec.progmem = true;
        else this.skipParens();
      }
      const d = { name: dc.name, q: dc.q, t: dc.t, at: dc.at };
      if (local && this.is('(')) {
        if (this.is(')', 1) && this.is('{', 2)) throw errAt(`${dc.name}() can't be written inside another function — is a } missing above it?`, dc.at);
        if (this.is(')', 1)) throw errAt(`remove the () after '${dc.name}' — with them C++ sees a function, not a variable`, dc.at);
        if (this.paramsAhead()) {
          // a function declared (or, by mistake, written) inside another one
          this.push();
          this.params();
          this.pop();
          if (this.is('{')) throw errAt(`${dc.name}() can't be written inside another function — is a } missing above it?`, dc.at);
          if (!this.accept(',')) break;
          dc = this.declarator(spec.t);
          continue;
        }
      }
      this.hide(dc.name);
      this.initializer(d);
      list.push(d);
      if (!this.accept(',')) break;
      dc = this.declarator(spec.t);
    }
    this.expect(';');
    return { k: 'decl', spec, list, at: spec.at };
  }

  typedefDecl() {
    this.next();
    const spec = this.declSpec();
    do {
      const dc = this.declarator(spec.t);
      let t = dc.t;
      if (this.is('(')) {
        this.push();
        const { params, variadic } = this.params();
        this.pop();
        t = fnT(t, params.map((p) => p.t), variadic);
      }
      // typedef struct { … } Name;
      if ((t.k === 'cls' || t.k === 'enum') && !t.d.name) t.d.name = dc.name;
      const here = this.scopes[this.scopes.length - 1];
      here.set(dc.name, t);
    } while (this.accept(','));
    this.expect(';');
  }
  /** using namespace std; using Number = float; using Base::name; (gives back the last name) */
  usingDecl() {
    this.next();
    let last = null;
    if (this.accept('namespace')) {
      this.next();
    } else if (this.peek().t === 'id' && this.is('=', 1)) {
      const name = this.ident();
      this.next();
      this.scopes[this.scopes.length - 1].set(name, this.typeId({ fn: true }));
    } else {
      while (!this.is(';') && this.peek().t !== 'eof') last = this.next().v;
    }
    this.expect(';');
    return last;
  }
  staticAssert() {
    this.next();
    this.skipParens();
    this.expect(';');
  }
  /** template <typename T, int N> → its parameters; opens a scope in which they are types. */
  templateParams() {
    const at = this.next();
    this.expect('<');
    if (this.is('>')) throw errAt(`template specialisations aren't supported in the simulator`, at);
    this.push();
    const scope = this.scopes[this.scopes.length - 1];
    const list = [];
    this.noGt++;
    do {
      if (this.is('typename') || this.is('class')) {
        this.next();
        if (this.is('...')) throw this.err(`templates with any number of parameters aren't supported in the simulator`);
        const name = this.ident('template parameter');
        scope.set(name, { k: 'tp', name, dep: true });
        list.push({ name, isType: true, def: this.accept('=') ? { t: this.typeId() } : null });
      } else {
        const spec = this.declSpec();
        const name = this.ident('template parameter');
        this.hide(name);
        list.push({ name, isType: false, t: spec.t, def: this.accept('=') ? { e: this.parseBin(7) } : null });
      }
    } while (this.accept(','));
    this.noGt--;
    this.closeAngle();
    return list;
  }

  // ---------- the whole sketch

  parseProgram() {
    while (this.peek().t !== 'eof') this.topLevel();
    if (this.open) throw errAt(`expected '}' at end of input`, this.eof);
    return this.items;
  }
  topLevel() {
    if (this.accept(';')) return;
    const tok = this.peek();
    if (this.open && this.accept('}')) {
      this.open--;
      return;
    }
    if (tok.t === 'id') {
      switch (tok.v) {
        case 'using': return this.usingDecl();
        case 'typedef': return this.typedefDecl();
        case 'static_assert': return this.staticAssert();
        case 'namespace':
          this.next();
          if (this.peek().t === 'id') this.namespaces.add(this.ident('namespace name'));
          this.expect('{');
          this.open++;
          return;
        case 'extern':
          if (this.peek(1).t === 'str') {
            this.p += 2;
            if (this.accept('{')) this.open++;
            return;
          }
          break;
        case 'inline':
          if (this.is('namespace', 1)) {
            this.next();
            return;
          }
          break;
        case 'template': {
          const tparams = this.templateParams();
          const from = this.items.length;
          this.inTemplate = true;
          this.tparams = tparams;
          if (!(this.is('struct') || this.is('class') || this.is('union'))) this.tparams = null;
          this.declaration();
          this.inTemplate = false;
          const scope = this.scopes.pop();
          for (const it of this.items.slice(from)) {
            if (it.k === 'func' && it.d) it.tnames = tparams;
            else if (it.k === 'func') {
              it.tparams = tparams;
              this.templates.add(it.name);
            }
            if (it.k === 'class' && it.d.tparams === tparams) this.scopes[this.scopes.length - 1].set(it.d.name, scope.get(it.d.name));
          }
          return;
        }
        case 'ISR':
          if (this.is('(', 1)) throw this.err(`ISR(...) timer interrupts aren't supported in the simulator — use millis() or attachInterrupt()`);
          break;
      }
      if (UNSUPPORTED[tok.v]) throw this.err(`${UNSUPPORTED[tok.v]} isn't supported in the simulator`);
    }
    this.declaration();
  }
  /** Class::Class(, Class::~Class( or Class::operator type( written outside the class? → the class */
  specialAhead() {
    let i = 0;
    while (this.is('inline', i)) i++;
    const tok = this.peek(i);
    if (tok.t !== 'id') return null;
    const t = this.lookupType(tok.v);
    if (!t || (t.k !== 'cls' && t.k !== 'tmpl')) return null;
    let j = i + 1;
    if (this.is('<', j)) {
      while (!this.is('>', j)) if (this.peek(++j).t === 'eof') return null;
      j++;
    }
    let d = t.d;
    while (this.is('::', j)) {
      const n = this.peek(j + 1);
      if (n.v === d.name && this.is('(', j + 2)) return { d, kind: 'ctor', at: j + 1 };
      if (n.v === '~') return { d, kind: 'dtor', at: j + 1 };
      if (n.v === 'operator' && this.peek(j + 2).t === 'id') return { d, kind: 'conv', at: j + 1 };
      const inner = this.nestedType(cls(d), n.v);
      if (inner?.k !== 'cls') return null;
      d = inner.d;
      j += 2;
    }
    return null;
  }
  declaration() {
    const tok = this.peek();
    const sp = this.specialAhead();
    if (sp) {
      this.p += sp.at;
      const fn = this.special(sp.d, sp.kind);
      fn.outside = true;
      this.items.push(fn);
      return;
    }
    if (!this.typeAhead()) {
      if (tok.t === 'op' && tok.v === '}') throw this.err(`unexpected '}' — is there one too many?`);
      if (tok.t === 'id' && ['if', 'for', 'while', 'do', 'switch', 'return'].includes(tok.v)) throw this.err(`'${tok.v}' has to be inside a function such as setup() or loop() — is there a } too many above?`);
      if (tok.t === 'id' && this.is('(', 1)) throw this.err(`expected a return type before '${tok.v}' (for example: void ${tok.v}(...))`);
      if (tok.t === 'id' && this.peek(1).t === 'id') throw this.err(`'${tok.v}' does not name a type`);
      if (tok.t === 'id' && !this.lookupType(tok.v)) throw this.err(`'${tok.v}' has to be used inside a function such as setup() or loop()`);
      throw this.err(`expected a declaration before '${this.show(tok)}'`);
    }
    const spec = this.declSpec();
    if (this.accept(';')) return; // only a struct, class or enum
    const dc = this.declarator(spec.t);
    if (this.is('(') && !dc.inner && (dc.q || dc.name.startsWith('operator') || dc.t.k === 'void' || this.paramsAhead())) {
      const fn = this.functionRest(spec, dc, dc.q);
      fn.outside = !!dc.q;
      fn.isStatic = spec.isStatic;
      this.items.push(fn);
      if (this.is(',')) throw this.err('declare one function at a time');
      return;
    }
    this.items.push(this.declarators(spec, dc, false));
  }

  // ---------- statements

  block() {
    const tok = this.expect('{');
    const body = [];
    this.push();
    while (!this.is('}')) {
      if (this.peek().t === 'eof') throw errAt(`expected '}' at end of input (a '{' on line ${tok.line} is never closed)`, this.eof);
      body.push(this.statement());
    }
    const end = this.next();
    this.pop();
    return { k: 'block', body, at: tok, end };
  }
  /** Declaration inside a function; enums written in it come first. */
  localDecl() {
    const spec = this.declSpec();
    let node;
    if (this.accept(';')) node = { k: 'empty', at: spec.at };
    else node = this.declarators(spec, this.declarator(spec.t), true);
    if (this.pre?.length) {
      node = { k: 'seq', list: [...this.pre, node], at: spec.at };
      this.pre = [];
    }
    return node;
  }
  /** The ( … ) of if, while and switch: a value, or a variable with its first value. */
  condition() {
    this.expect('(');
    if (this.typeAhead()) {
      const spec = this.declSpec();
      const dc = this.declarator(spec.t);
      const d = { name: dc.name, t: dc.t, at: dc.at };
      this.initializer(d);
      if (!this.is(';')) {
        this.expect(')');
        return { decl: { k: 'decl', spec, list: [d], at: spec.at }, e: { k: 'id', name: d.name, at: d.at } };
      }
      this.next();
      const e = this.parseExpr();
      this.expect(')');
      return { decl: { k: 'decl', spec, list: [d], at: spec.at }, e };
    }
    const e = this.parseExpr();
    this.expect(')');
    return { decl: null, e };
  }
  statement() {
    this.skipAttributes();
    const tok = this.peek();
    const at = tok;
    if (tok.t === 'op') {
      if (tok.v === '{') return this.block();
      if (this.accept(';')) return { k: 'empty', at };
    }
    if (tok.t === 'id') {
      switch (tok.v) {
        case 'if': {
          this.next();
          this.accept('constexpr');
          this.push();
          const c = this.condition();
          const then = this.statement();
          const els = this.accept('else') ? this.statement() : null;
          this.pop();
          return { k: 'if', decl: c.decl, cond: c.e, then, els, at };
        }
        case 'while': {
          this.next();
          this.push();
          const c = this.condition();
          const body = this.statement();
          this.pop();
          return { k: 'while', decl: c.decl, cond: c.e, body, at };
        }
        case 'do': {
          this.next();
          const body = this.statement();
          this.expect('while');
          this.expect('(');
          const cond = this.parseExpr();
          this.expect(')');
          this.expect(';');
          return { k: 'do', cond, body, at };
        }
        case 'for': return this.forStatement();
        case 'switch': {
          this.next();
          this.push();
          const c = this.condition();
          this.expect('{');
          const cases = [];
          let cur = null;
          while (!this.is('}')) {
            const ct = this.peek();
            if (ct.t === 'eof') throw errAt(`expected '}' at end of input (the switch on line ${tok.line} is never closed)`, this.eof);
            if (this.accept('case')) {
              const v = this.parseCond();
              const to = this.accept('...') ? this.parseCond() : null;
              this.expect(':');
              cur = { v, to, body: [], at: ct };
              cases.push(cur);
            } else if (this.accept('default')) {
              this.expect(':');
              cur = { v: null, body: [], at: ct };
              cases.push(cur);
            } else {
              if (!cur) throw this.err(`statement before the first 'case' label`);
              cur.body.push(this.statement());
            }
          }
          this.next();
          this.pop();
          return { k: 'switch', decl: c.decl, e: c.e, cases, at };
        }
        case 'break':
        case 'continue':
          this.next();
          this.expect(';');
          return { k: tok.v, at };
        case 'return': {
          this.next();
          const e = this.is(';') ? null : this.is('{') ? this.initList() : this.parseExpr();
          this.expect(';');
          return { k: 'return', e, at };
        }
        case 'else': throw this.err(`'else' without a previous 'if'`);
        case 'case':
        case 'default': throw this.err(`'${tok.v}' label not within a switch statement`);
        case 'typedef':
          this.typedefDecl();
          return { k: 'empty', at };
        case 'using':
          this.usingDecl();
          return { k: 'empty', at };
        case 'static_assert':
          this.staticAssert();
          return { k: 'empty', at };
        case 'asm':
        case '__asm__':
          // asm("nop") is a short wait; anything else can't be run
          if (this.toks.slice(this.p, this.p + 5).some((x) => x.t === 'str' && /^\s*(nop\s*)+$/.test(x.v.replace(/\\[nt]/g, ' ')))) {
            while (!this.accept(';')) if (this.next().t === 'eof') throw this.err(`expected ';'`);
            return { k: 'empty', at };
          }
          break;
        case 'template': case 'namespace': throw this.err(`'${tok.v}' has to be outside of functions`);
      }
      if (UNSUPPORTED[tok.v]) throw this.err(`${UNSUPPORTED[tok.v]} isn't supported in the simulator`);
      if (this.is(':', 1) && !RESERVED.has(tok.v)) throw this.err(`labels and goto aren't supported in the simulator — use a loop or a function`);
      if (this.typeAhead()) return this.localDecl();
    }
    const e = this.parseExpr();
    this.expect(';');
    return { k: 'expr', e, at };
  }
  forStatement() {
    const at = this.next();
    this.expect('(');
    this.push();
    let init = null;
    if (!this.accept(';')) {
      if (this.typeAhead()) {
        const spec = this.declSpec();
        const dc = this.declarator(spec.t);
        if (this.accept(':')) {
          const e = this.is('{') ? this.initList() : this.parseExpr();
          this.expect(')');
          this.hide(dc.name);
          const body = this.statement();
          this.pop();
          return { k: 'forin', name: dc.name, t: dc.t, e, body, at, nameAt: dc.at };
        }
        init = this.declarators(spec, dc, true);
      } else {
        init = { k: 'expr', e: this.parseExpr(), at };
        this.expect(';');
      }
    }
    const cond = this.is(';') ? null : this.parseExpr();
    this.expect(';');
    const step = this.is(')') ? null : this.parseExpr();
    this.expect(')');
    const body = this.statement();
    this.pop();
    return { k: 'for', init, cond, step, body, at };
  }

  // ---------- expressions

  parseExpr() {
    let e = this.parseAssign();
    while (this.is(',')) {
      const at = this.next();
      e = { k: 'comma', a: e, b: this.parseAssign(), at };
    }
    return e;
  }
  parseAssign() {
    const left = this.parseCond();
    const tok = this.peek();
    if (tok.t === 'op' && ASSIGN.has(tok.v)) {
      this.next();
      return { k: 'assign', op: tok.v, a: left, b: this.is('{') ? this.initList() : this.parseAssign(), at: tok };
    }
    return left;
  }
  parseCond() {
    const c = this.parseBin(0);
    if (!this.is('?')) return c;
    const at = this.next();
    const a = this.parseExpr();
    this.expect(':');
    return { k: 'cond', c, a, b: this.parseAssign(), at };
  }
  parseBin(level) {
    if (level >= LEVELS.length) return this.parseUnary();
    let a = this.parseBin(level + 1);
    for (;;) {
      const tok = this.peek();
      const v = tok.v === 'and' ? '&&' : tok.v === 'or' ? '||' : tok.v;
      if (tok.t !== 'op' && v === tok.v) return a;
      if (!LEVELS[level].has(v) || (this.noGt && (v === '>' || v === '>>'))) return a;
      this.next();
      a = { k: 'bin', op: v, a, b: this.parseBin(level + 1), at: tok };
    }
  }
  parseUnary() {
    const at = this.peek();
    if (at.t === 'op') {
      switch (at.v) {
        case '!': case '~': case '-': case '+':
          this.next();
          return { k: 'un', op: at.v, a: this.parseUnary(), at };
        case '++': case '--':
          this.next();
          return { k: 'pre', op: at.v, a: this.parseUnary(), at };
        case '&':
          this.next();
          return { k: 'addr', a: this.parseUnary(), at };
        case '*':
          this.next();
          return { k: 'deref', a: this.parseUnary(), at };
        case '(':
          if (this.typeAhead(1)) {
            this.next();
            const t = this.typeId();
            this.expect(')');
            return { k: 'cast', t, a: this.is('{') ? this.initList() : this.parseUnary(), at };
          }
      }
    } else if (at.t === 'id') {
      if (at.v === 'not') {
        this.next();
        return { k: 'un', op: '!', a: this.parseUnary(), at };
      }
      if (at.v === 'sizeof') {
        this.next();
        if (this.is('(') && (this.typeAhead(1) || (this.is(')', 2) && (this.lookupType(this.peek(1).v) || WORDS.has(this.peek(1).v))))) {
          this.next();
          const t = this.typeId();
          this.expect(')');
          return { k: 'sizeof', t, at };
        }
        return { k: 'sizeof', a: this.parseUnary(), at };
      }
      if (at.v === 'new') return this.newExpr();
      if (at.v === 'delete') {
        this.next();
        const many = this.is('[') && this.is(']', 1);
        if (many) this.p += 2;
        return { k: 'delete', a: this.parseUnary(), many, at };
      }
    }
    return this.parsePostfix();
  }
  newExpr() {
    const at = this.next();
    if (this.is('(')) this.skipParens(); // new (std::nothrow) …
    let t = this.declSpec().t;
    while (this.accept('*')) t = ptr(t);
    const node = { k: 'new', t, n: null, args: null, init: null, at };
    if (this.accept('[')) {
      node.n = this.parseExpr();
      this.expect(']');
      if (this.is('(')) this.skipParens();
    } else if (this.accept('(')) node.args = this.args();
    if (this.is('{')) node.init = this.initList();
    return node;
  }
  /** Arguments up to and including the closing ). */
  args() {
    const list = [];
    const saved = this.noGt;
    this.noGt = 0;
    while (!this.is(')')) {
      list.push(this.is('{') ? this.initList() : this.parseAssign());
      if (!this.accept(',')) break;
    }
    this.expect(')');
    this.noGt = saved;
    return list;
  }
  parsePostfix() {
    let e = this.parsePrimary();
    for (;;) {
      const at = this.peek();
      if (at.t !== 'op') return e;
      if (at.v === '(') {
        this.next();
        e = { k: 'call', f: e, args: this.args(), at };
      } else if (at.v === '[') {
        this.next();
        const saved = this.noGt;
        this.noGt = 0;
        const i = this.parseExpr();
        this.expect(']');
        this.noGt = saved;
        e = { k: 'index', a: e, i, at };
      } else if (at.v === '.' || at.v === '->') {
        this.next();
        const nt = this.peek();
        let q = null;
        if (nt.t === 'id' && this.is('::', 1) && this.lookupType(nt.v)?.k === 'cls') {
          q = this.lookupType(nt.v).d;
          this.p += 2;
        }
        if (this.is('operator')) e = { k: 'member', obj: e, name: this.operatorName(), arrow: at.v === '->', q, at: nt };
        else if (this.peek().t === 'num' && at.v === '.') throw this.err(`expected a member name before '${this.show(nt)}'`);
        else e = { k: 'member', obj: e, name: this.ident('member name'), arrow: at.v === '->', q, at: q ? this.toks[this.p - 1] : nt };
      } else if (at.v === '++' || at.v === '--') {
        this.next();
        e = { k: 'post', op: at.v, a: e, at };
      } else return e;
    }
  }
  parsePrimary() {
    const tok = this.peek();
    const at = tok;
    switch (tok.t) {
      case 'num':
        this.next();
        return { k: 'num', v: tok.v, float: !!tok.float, hex: !!tok.hex, suf: tok.suf, at };
      case 'char':
        this.next();
        return { k: 'char', v: tok.v, at };
      case 'str': {
        let s = this.next().v;
        while (this.peek().t === 'str') s += this.next().v;
        return { k: 'str', v: s, at };
      }
      case 'id': return this.primaryName();
      case 'op':
        if (tok.v === '(') {
          this.next();
          const saved = this.noGt;
          this.noGt = 0;
          const e = this.parseExpr();
          this.expect(')');
          this.noGt = saved;
          return { ...e, paren: true };
        }
        if (tok.v === '[') return this.lambda();
        if (tok.v === '::') {
          this.next();
          const e = this.primaryName();
          return e.k === 'id' && !e.q ? { ...e, up: true } : e; // the global one, not the one of the class
        }
        if (tok.v === '{') throw this.err(`unexpected '{' — brace lists can only initialize a variable`);
    }
    throw this.err(tok.t === 'eof' ? `expected an expression before the end of the sketch` : `expected an expression before '${this.show(tok)}'`);
  }
  primaryName() {
    const at = this.peek();
    const v = at.v;
    if (at.t !== 'id') this.ident(); // after a '::': it says what is wrong
    if (v === 'true' || v === 'false') {
      this.next();
      return { k: 'bool', v: v === 'true', at };
    }
    if (v === 'nullptr' || v === 'this') {
      this.next();
      return { k: v === 'this' ? 'this' : 'null', at };
    }
    if (CASTS.has(v)) {
      this.next();
      this.expect('<');
      const t = this.typeId();
      this.closeAngle();
      this.expect('(');
      const a = this.parseExpr();
      this.expect(')');
      return { k: 'cast', t, a, at };
    }
    if (UNSUPPORTED[v]) throw this.err(`${UNSUPPORTED[v]} isn't supported in the simulator`);
    if (v === 'va_arg' && this.is('(', 1)) {
      this.p += 2;
      const args = [this.parseAssign()];
      this.expect(',');
      const type = this.typeId();
      this.expect(')');
      return { k: 'call', f: { k: 'id', name: v, q: null, at }, args, type, at };
    }
    // int(x), String(x), Led(13), Point{1, 2}
    if (WORDS.has(v) || v === 'typename') {
      const word = v === 'unsigned' || v === 'signed' || v === 'long' || v === 'short' ? this.declSpec().t : (this.next(), T(v === 'int' ? (target.wide ? 'i32' : 'i16') : v === 'float' ? 'f' : v === 'double' ? (target.wide ? 'd' : 'f') : v));
      if (!this.is('(') && !this.is('{')) throw errAt(`expected an expression before '${v}'`, at);
      return this.construct(word, at);
    }
    const ty = this.typeAt(0);
    if (ty && !ty.scope) {
      const n = this.p + ty.n;
      const after = this.toks[n];
      if (after?.t === 'op' && (after.v === '(' || after.v === '{' || (after.v === '<' && takesArgs(ty.t)))) {
        const t = this.typeName();
        if (this.is('(') || this.is('{')) return this.construct(t, at);
        if (this.is('::')) return this.scoped(t, at);
        throw this.err(`expected '(' before '${this.show(this.peek())}'`);
      }
      this.p = n;
      throw this.err(`expected a value, but '${v}' is a type`, at);
    }
    if (ty?.scope) {
      this.p += ty.n;
      return this.scoped(ty.t, at);
    }
    if (this.is('::', 1) && (v === 'std' || this.namespaces.has(v))) {
      this.p += 2;
      return this.primaryName();
    }
    if (this.is('::', 1)) throw this.err(this.env.missing(v) || `'${v}' has not been declared`);
    if (RESERVED.has(v)) throw this.err(`expected an expression before '${v}'`);
    this.next();
    const node = { k: 'id', name: v, q: null, at };
    if (this.is('<') && this.templates.has(v) && (this.typeAhead(1) || WORDS.has(this.peek(1).v) || this.argsAhead())) node.targs = this.templateArgs();
    return node;
  }
  /** Class::name or Enum::NAME, at the ::. */
  scoped(t, at) {
    this.expect('::');
    const name = this.is('operator') ? this.operatorName() : this.ident();
    return { k: 'id', name, q: t, at: this.toks[this.p - 1] ?? at };
  }
  construct(t, at) {
    if (this.is('{')) return { k: 'make', t, args: null, init: this.initList(), at };
    this.expect('(');
    return { k: 'make', t, args: this.args(), init: null, at };
  }
  lambda() {
    const at = this.next();
    const caps = { all: null, list: [], self: false };
    while (!this.is(']')) {
      if ((this.is('=') || this.is('&')) && (this.is(',', 1) || this.is(']', 1))) caps.all = this.next().v;
      else if (this.is('*') && this.is('this', 1)) {
        this.p += 2;
        caps.self = true;
      } else if (this.accept('this')) caps.self = true;
      else {
        const byRef = !!this.accept('&');
        const tok = this.peek();
        caps.list.push({ name: this.ident('captured variable'), byRef, init: this.accept('=') ? this.parseAssign() : null, at: tok });
      }
      if (!this.accept(',')) break;
    }
    this.expect(']');
    this.push();
    const { params } = this.is('(') ? this.params() : { params: [] };
    const node = { k: 'lambda', caps, params, ret: null, mutable: false, body: null, at };
    for (;;) {
      if (this.accept('mutable')) node.mutable = true;
      else if (this.accept('->')) node.ret = this.typeId();
      else if (this.is('noexcept') || this.is('constexpr')) this.next();
      else break;
    }
    const saved = [this.pre, this.noGt];
    this.pre = [];
    this.noGt = 0;
    node.body = this.block();
    [this.pre, this.noGt] = saved;
    this.pop();
    return node;
  }
}
