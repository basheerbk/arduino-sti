// Syntax tree → JavaScript: the whole sketch, its functions, classes and statements.
//
// Every function of the sketch becomes a generator, so the program can pause inside delay() or
// a long loop while the virtual board (runtime.js) runs the circuit. $ is the board, $.now its
// clock in cycles and $.ln the line being run (tab number × 100000 + line).
import { ExprGen, isPure, lit, VOID, BOOL } from './exprs.js';
import { CompileError } from './errors.js';
import {
  T, arr, ptr, ref, fnT, cls, constOf, plain, target, nk, isNum, isInt, isCls, isObj, isPtr, isWhole, isCharPtr,
  intT, uintT, arrayOf, layout, typeName, typeKey, same,
} from './types.js';

const STMT_CYCLES = 8; // ~0.5 µs per statement
const MAX_ERRORS = 8;
// What a class that inherits from Print writes with: write(one byte) and write(buffer, length).
const WRITE = '$v_write';
const WRITE_ALL = '$v_writeAll';
const isByte = (t) => !!nk(t) && layout(t)[0] === 1;
const safeName = (s) => s.replace(/[^\w$]/g, (c) => `$${c.charCodeAt(0).toString(16)}`);
const paramKey = (ps) => ps.map((p) => typeKey(p.t)).join(',');

export class Gen extends ExprGen {
  /** @param keep { boxed } what an earlier translation found out: variables whose address is taken */
  constructor(env, files, keep) {
    super();
    this.env = env;
    this.builtins = env.builtins;
    this.files = files;
    this.boxed = keep.boxed;
    this.again = false;
    this.errors = [];
    this.globals = new Map();
    this.globalList = [];
    this.funcs = new Map();
    this.classes = new Map(); // class of the parser → what is known about it
    this.rawClasses = new Set();
    this.jsNames = new Map();
    this.takenNames = new Set();
    this.outside = new Map(); // class → its functions that are written outside it
    this.scopes = [];
    this.todo = []; // functions that still have to be translated
    this.code = [];
    this.statics = [];
    this.pool = new Map();
    this.insts = new Map();
    this.flash = false;
    this.dyn = false;
    this.tenv = null;
    this.order = 0;
    this.count = 0;
    this.uses = new Set(); // Serial, Wire…
    this.root = this.here = seen(); // what the global variables use, and what is being translated uses
    this.globalCtx = this.newCtx({});
    this.ctx = this.globalCtx;
  }
  newCtx(c) {
    return { temps: 0, maxTemps: 0, cls: null, self: null, lambda: null, outer: null, F: null, ret: VOID, ...c };
  }
  /** Runs f and then puts everything about "where we are" back. */
  aside(f, set = {}) {
    const saved = {};
    for (const k of ['ctx', 'scopes', 'tenv', 'order', 'dyn', 'flash', 'here', ...Object.keys(set)]) saved[k] = this[k];
    Object.assign(this, set);
    try {
      return f();
    } finally {
      Object.assign(this, saved);
    }
  }
  /** Notes a problem and goes on, so that several can be shown at once. */
  attempt(f) {
    if (this.errors.length >= MAX_ERRORS) return;
    try {
      f();
    } catch (e) {
      if (!(e instanceof CompileError)) throw e;
      this.errors.push(e);
    }
  }

  // ---------- the whole sketch

  program(items) {
    const init = [];
    this.lateInit = init;
    items.forEach((it, i) => {
      if (it.k !== 'func') return;
      it.order = i;
      if (it.d) this.outside.set(it.d, [...(this.outside.get(it.d) ?? []), { node: it, order: i }]);
      else this.attempt(() => this.addFunction(it, i));
    });
    items.forEach((it, i) => {
      this.order = i;
      this.attempt(() => {
        if (it.k === 'enum') this.enumDecl(it.d);
        else if (it.k === 'class' && !it.d.tparams && !it.d.inT) this.defineClass(it.d, null);
        else if (it.k === 'decl') this.globalDecl(it, init);
      });
    });
    for (const list of this.funcs.values()) for (const F of list) if (F.node.body && !F.node.tparams) this.todo.push(F);
    for (let F; (F = this.todo.shift()); ) this.attempt(() => this.genFunction(F));
    if (!this.errors.length) {
      for (const name of ['setup', 'loop']) {
        if (this.funcs.get(name)?.some((F) => F.node.body)) continue;
        const near = [...this.funcs.values()].flat().find((F) => F.node.body && !F.node.params?.length && distance(F.node.name.toLowerCase(), name, 2) < 2);
        this.errors.push(near
          ? this.err(`Your sketch needs a function with the name '${name}', but this one is called '${near.node.name}'`, near.node)
          : new CompileError(`Your sketch needs a ${name}() function: void ${name}() { ... }`));
      }
    }
    if (this.errors.length) return '';
    const temps = this.tempDecl(this.globalCtx);
    const se = this.funcs.get('serialEvent')?.find((F) => F.node.body && !F.node.params.length);
    return [
      '"use strict";',
      ...[...this.classes.values()].filter((I) => !I.d.tparams).map((I) => this.classCode(I)),
      ...[...this.pool].map(([v, js]) => `const ${js}=$.lit(${JSON.stringify(v)});`),
      ...this.statics,
      ...this.globalList,
      ...this.code,
      `function* $init(){${temps}\n${init.join('\n')}\n}`,
      `return { init: $init, setup: f_setup, loop: f_loop, serialEvent: ${se?.js ?? 'null'} };`,
    ].join('\n');
  }
  tempDecl(ctx) {
    return ctx.maxTemps ? `let ${[...Array(ctx.maxTemps).keys()].map((i) => '$t' + i).join(',')};` : '';
  }
  pooled(v) {
    if (!this.pool.has(v)) this.pool.set(v, `$s${this.pool.size}`);
    return this.pool.get(v);
  }

  addFunction(it, order) {
    const list = this.funcs.get(it.name) ?? [];
    this.funcs.set(it.name, list);
    if (it.name.startsWith('operator') && !it.params.some((p) => p.t.k !== 'ref' ? isWhole(p.t) || p.t.dep || p.t.k === 'enum' : true)) {
      throw this.err(`${it.name} needs at least one parameter of a class of yours`, it);
    }
    const key = paramKey(it.params) + (it.tparams ? '<>' : '');
    const old = list.find((F) => F.key === key);
    if (old) {
      if (old.node.body && it.body) throw this.err(`redefinition of '${it.name}()'`, it);
      old.defs = it.params.map((p, i) => p.def ?? old.defs?.[i] ?? old.node.params[i].def);
      if (it.body) old.node = it;
      return;
    }
    if (it.isStatic === undefined) it.isStatic = false;
    const js = `f_${safeName(it.name)}${list.length ? `$${list.length}` : ''}`;
    list.push({ node: it, name: it.name, kind: 'fn', d: null, key, order: 0, js, env: null });
  }
  /** Works out the types in a function's first line. */
  sig(F) {
    if (F.params) return F;
    this.aside(() => {
      F.params = F.node.params.map((p, i) => {
        const t = this.norm(this.ty(p.t));
        if (t.k === 'void') throw this.err(`parameter '${p.name ?? ''}' declared void`, p);
        if (t.k === 'auto' || (t.k === 'ref' && t.to.k === 'auto')) throw this.err(`parameter '${p.name ?? ''}' needs a type here (auto only works in templates)`, p);
        return { name: p.name, t, def: p.def ?? F.defs?.[i], node: p };
      });
      F.ret = this.norm(this.ty(F.node.ret));
    }, { tenv: F.env, ctx: this.newCtx({ cls: F.d }), scopes: [] });
    if (F.ret.k === 'auto' && F.node.body && !F.busy) this.genFunction(F);
    return F;
  }
  /** const T& is passed as a value, unless T is an object. */
  norm(t) {
    if (t.k !== 'ref') return t;
    if (t.to.k === 'fn') return t.to;
    return t.to.c && !isWhole(t.to) && t.to.k !== 'arr' ? t.to : t;
  }
  /** F is called: it has to exist, and a template has to be translated for these types. */
  reach(F, node) {
    this.sig(F);
    this.here.funcs.add(F);
    if (F.pure) return;
    if (!F.node.body && !F.node.isDefault && !F.implicit) {
      const name = F.d ? `${F.d.name}::${F.name}` : F.name;
      throw this.err(F.node.isDeleted ? `use of deleted function '${name}()'` : `'${name}()' is declared but never defined`, node);
    }
    if (!F.done && !F.queued && (F.of || F.env || F.implicit)) {
      F.queued = true;
      this.todo.push(F);
    }
  }
  /** Default arguments belong to the place where the function was declared. */
  asGlobal(F, f) {
    const { ctx } = this;
    return this.aside(f, { scopes: [], tenv: F.env, order: Math.max(F.order, this.order), ctx: Object.assign(Object.create(ctx), { cls: F.d, get temps() { return ctx.temps; }, set temps(v) { ctx.temps = v; }, get maxTemps() { return ctx.maxTemps; }, set maxTemps(v) { ctx.maxTemps = v; } }) });
  }

  genFunction(F) {
    if (F.done || F.busy) return;
    F.busy = true;
    F.seen = seen();
    this.aside(() => {
      if (F.ret?.k !== 'auto') this.sig(F);
      const { node } = F;
      if ((F.name === 'setup' || F.name === 'loop') && !F.d && (F.ret.k !== 'void' || node.params.length)) throw this.err(`${F.name}() must be declared as: void ${F.name}()`, node);
      const ctx = (this.ctx = this.newCtx({ F, cls: F.d, ret: F.ret.k === 'auto' ? null : F.ret }));
      if (F.d && !F.isStatic) ctx.self = F.isConst ? constOf(cls(F.d)) : cls(F.d);
      this.scopes = [new Map()];
      const params = ctx.self ? ['$this'] : [];
      let head = '';
      F.params.forEach((p, i) => {
        const js = p.name ? this.localName(p.name) : `$p${i}`;
        params.push(js);
        if (p.name) head += this.declareParam(p.name, js, p.t, p.node, ctx);
      });
      if (node.variadic) params.push('$va');
      if (F.kind === 'ctor') head += this.ctorInits(F);
      let body = node.body ? this.statements(node.body.body) : '';
      if (F.kind === 'dtor') body = `try {\n${body}\n} finally {${this.dtorRest(F.d)}}`;
      if (ctx.ret === null) F.ret = VOID;
      else if (F.ret.k === 'auto') F.ret = ctx.ret;
      const end = F.kind === 'ctor' ? 'return $this;' : F.ret.k === 'void' ? '' : F.ret.k === 'ref' ? '' : `return ${this.zero(F.ret, node)};`;
      this.code.push(`function* ${F.js}(${params.join(', ')}){if(($.now+=12)>=$.lim)yield 0;${this.tempDecl(ctx)}${head}\n${body}\n${end}}`);
    }, { tenv: F.env, order: Math.max(F.order, this.bodyOrder(F)), here: F.seen });
    F.done = true;
    F.busy = false;
  }
  /** Position of the function's body in the sketch: it only sees what was declared before it. */
  bodyOrder(F) {
    return F.node.order ?? Infinity;
  }
  declareParam(name, js, t, node, ctx) {
    const sym = { js, node, ctx, t: t.k === 'ref' ? t.to : t, ref: t.k === 'ref' && !isWhole(t.to) && t.to.k !== 'arr' };
    let head = '';
    if (this.boxed.has(node) && !sym.ref && !isWhole(sym.t) && sym.t.k !== 'arr') {
      sym.box = true;
      head = `${js} = ${this.box(js, sym.t)};`;
    }
    this.declare(name, sym, node);
    return head;
  }

  // ---------- names

  declare(name, sym, node) {
    const scope = this.scopes.length ? this.scopes[this.scopes.length - 1] : this.globals;
    const old = scope.get(name);
    if (old && !old.extern) throw this.err(`redeclaration of '${name}'`, node);
    if (!this.scopes.length) {
      if (this.funcs.has(name)) throw this.err(`'${name}' is already a function`, node);
      sym.order = this.order;
    }
    scope.set(name, sym);
    return sym;
  }
  /** The JavaScript name of a local variable. One that hides another gets its own name: the lines before it, and ::name, still mean the other one. */
  localName(name) {
    return `v_${name}${this.globals.has(name) || this.scopes.some((s) => s.has(name)) ? `$${++this.count}` : ''}`;
  }
  /** The variable, constant or field that a name stands for, or null. */
  find(e) {
    const { name } = e;
    if (e.q) {
      const q = this.ty(e.q);
      if (q.k === 'enum') {
        const m = this.enumerators(q.d).get(name);
        if (!m) throw this.err(`'${name}' is not a member of '${typeName(q)}'`, e);
        return m;
      }
      if (q.k !== 'cls') throw this.err(`'${name}' is not a member of '${typeName(q)}'`, e);
      const m = this.member(q.d, name, e);
      if (!m) throw this.err(`'${name}' is not a member of '${typeName(q)}'${this.didYouMean(name, this.memberNames(q.d))}`, e);
      if (m.field && !(this.ctx.self && this.derives(this.ctx.cls, q.d))) throw this.err(`'${typeName(q)}::${name}' belongs to an object — use it as object.${name}`, e);
      return m.methods ? null : m.sym ?? m;
    }
    for (let i = this.scopes.length - 1; i >= 0 && !e.up; i--) {
      const s = this.scopes[i].get(name);
      if (s) return s;
    }
    const t = e.up ? null : this.tenv?.names.get(name);
    if (t?.cv !== undefined) return t;
    for (let d = e.up ? null : this.ctx.cls; d; d = d.outer) {
      const m = this.classes.has(d) ? this.member(d, name) : null;
      if (m) return m.methods ? null : m.sym ?? m;
    }
    const g = this.globals.get(name);
    if (g && g.order > this.order) throw this.err(`'${name}' was not declared in this scope — it is declared further down, so move that line above this function`, e);
    return g ?? null;
  }
  /** s is used here: a lambda has to capture the variables of the function around it. */
  use(s, e) {
    this.here.syms.add(s);
    if (s.cv !== undefined) return s;
    this.dyn = true;
    return s.ctx && s.ctx !== this.ctx && s.ctx !== Object.getPrototypeOf(this.ctx) ? this.capture(s, e, this.ctx) : s;
  }
  capture(s, e, ctx) {
    if (ctx === s.ctx || !ctx.lambda) return s;
    const have = ctx.caps.get(s);
    if (have) return have;
    const { caps } = ctx.lambda;
    if (!caps.all) throw this.err(`'${e.name}' is not captured — write [&] or [${e.name}] at the start of the lambda`, e);
    const from = this.capture(s, e, ctx.outer);
    if (caps.all === '&') {
      ctx.caps.set(s, from);
      return from;
    }
    const keys = (ctx.lambda.auto ??= new Map());
    if (!keys.has(e.name)) keys.set(e.name, { name: e.name });
    return this.captureCopy(ctx, s, from, keys.get(e.name));
  }
  /** The lambda gets a copy of the variable. */
  captureCopy(ctx, s, from, node) {
    const value = this.read(this.symPlace(from, { name: node.name }));
    const t = ctx.lambda.mutable ? s.t : s.t.k === 'arr' ? s.t : constOf(s.t);
    const sym = { js: `v_${node.name}`, node, ctx, t };
    let c = isCls(s.t) ? `new ${this.jsClass(s.t.d)}().$set(${value.c})` : s.t.k === 'arr' ? `$.copy(${value.c})` : value.c;
    if (this.boxed.has(node) && !isWhole(t) && t.k !== 'arr') {
      sym.box = true;
      c = this.box(c, t);
    }
    ctx.caps.set(s, sym);
    ctx.copies.push([sym.js, c]);
    return sym;
  }

  ident(e) {
    const s = this.find(e);
    if (s?.field) return this.read(this.fieldPlace(this.selfObject(e), s.field, e));
    if (s) return this.read(this.symPlace(this.use(s, e), e));
    const { name } = e;
    const own = e.up ? null : this.ownMethods(e);
    if (own) {
      const F = this.sig(own.list[0]);
      if (!F.isStatic) throw this.err(`'${name}' is a function of the class — call it with ${name}(), or use a lambda: [this]() { ${name}(); }`, e);
      this.reach(F, e);
      return { c: F.js, t: fnT(F.ret, F.params.map((p) => p.t), !!F.node.variadic) };
    }
    if (e.q) throw this.err(`'${name}' is not a member of '${typeName(e.q)}'`, e);
    const fs = this.funcs.get(name);
    if (fs) {
      if (fs.length > 1 || fs[0].node.tparams) return { c: 'null', t: { k: 'overload' }, set: fs.filter((F) => !F.node.tparams), name };
      const F = this.sig(fs[0]);
      this.reach(F, e);
      return { c: F.js, t: fnT(F.ret, F.params.map((p) => p.t), !!F.node.variadic), F };
    }
    const v = this.env.value(name);
    if (v) {
      if (v.t.k === 'obj') {
        this.uses.add(name);
        this.dyn = true;
        return { c: v.c, t: v.t, lv: true };
      }
      if (v.c) return { c: v.c, t: v.t };
      if (v.reg) {
        this.dyn = true;
        return { c: `$.reg('${v.reg}')`, t: v.t, lv: true };
      }
      return { ...lit(v.v, v.t), zero: name === 'NULL' };
    }
    if (/^B[01]{1,8}$/.test(name)) return lit(parseInt(name.slice(1), 2), intT());
    if (this.builtins[name]) throw this.err(`'${name}' is a function — call it with ${name}(...)`, e);
    throw this.err(this.env.missing(name) || `'${name}' was not declared in this scope${this.didYouMean(name)}`, e);
  }
  /** " — did you mean …?" when a known name is almost the same. */
  didYouMean(name, from) {
    const known = new Set(from ?? [...this.scopes.flatMap((s) => [...s.keys()]), ...this.globals.keys(), ...this.funcs.keys(), ...this.env.names()]);
    if (!from && this.ctx.cls && this.classes.has(this.ctx.cls)) for (const n of this.memberNames(this.ctx.cls)) known.add(n);
    const low = name.toLowerCase();
    let best = null;
    let least = name.length < 4 ? 1 : name.length < 8 ? 2 : 3;
    for (const n of known) {
      if (n === name || Math.abs(n.length - name.length) >= least) continue;
      const d = n.toLowerCase() === low ? 0 : distance(low, n.toLowerCase(), least);
      if (d < least) [best, least] = [n, d];
    }
    return best ? ` — did you mean '${best}'?` : '';
  }

  // ---------- types

  /** A type with its open parts filled in: array sizes and template parameters. */
  ty(t) {
    if (!t.dep) return t;
    const keep = (x) => (t.c && !x.c ? constOf(x) : x);
    switch (t.k) {
      case 'tp': {
        const b = this.tenv?.names.get(t.name);
        if (!b?.t) throw new CompileError(`template parameter '${t.name}' has no type here`);
        return keep(b.t);
      }
      case 'arr': {
        const n = t.n !== null && typeof t.n === 'object' ? this.arraySize(t.n) : t.n;
        return arr(this.ty(t.of), n);
      }
      case 'ptr': return keep(ptr(this.ty(t.to)));
      case 'ref': return ref(this.ty(t.to), t.rv);
      case 'fn': return fnT(this.ty(t.ret), t.params.map((p) => this.ty(p)), t.variadic);
      case 'cls': return keep(cls(this.instanceOf(t.d)));
      case 'tcls': return keep(cls(this.instantiate(t.d, t.args)));
    }
    return t;
  }
  arraySize(e) {
    const n = this.constInt(e, 'array size');
    if (n < 0) throw this.err(`the size of an array can't be negative (${n})`, e);
    if (n > 1e6) throw this.err(`an array of ${n} is far too big for this board`, e);
    return n;
  }
  /** Inside a template: the class made for the types in use now. */
  instanceOf(d) {
    const env = this.tenv;
    const have = env?.inst.get(d);
    if (have) return have;
    if (!env) throw new CompileError(`'${d.name}' can only be used inside its template`, d.at.line, d.at.col, d.at.f);
    const nd = this.cloneClass(d, d.name);
    env.inst.set(d, nd);
    this.defineClass(nd, env);
    return nd;
  }
  cloneClass(d, name) {
    return { ...d, id: `${d.id}_${++this.count}`, name, tparams: null, inT: false, type: undefined, size: undefined, of: d };
  }
  templateArg(p, a, at) {
    if (p.isType) {
      if (!a.t) throw this.err(`template parameter '${p.name}' needs a type`, a.e ?? at);
      return { t: this.ty(a.t) };
    }
    if (!a.e) throw this.err(`template parameter '${p.name}' needs a value`, at);
    return { cv: this.constInt(a.e, `template parameter '${p.name}'`), t: this.ty(p.t) };
  }
  instantiate(d, args) {
    const names = new Map();
    const list = d.tparams.map((p, i) => {
      const a = args[i] ?? p.def;
      if (!a) throw this.err(`'${d.name}' needs ${d.tparams.length} template arguments`, d);
      const v = args[i] ? this.templateArg(p, a, d) : this.aside(() => this.templateArg(p, a, d), { tenv: { names, inst: new Map() } });
      names.set(p.name, v);
      return v;
    });
    const key = `${d.id}<${list.map((v) => (v.cv !== undefined ? v.cv : typeKey(v.t))).join(',')}>`;
    if (this.insts.has(key)) return this.insts.get(key);
    if (this.insts.size > 200) throw this.err('too many versions of a template', d);
    const nd = this.cloneClass(d, `${d.name}<${list.map((v) => (v.cv !== undefined ? v.cv : typeName(v.t))).join(', ')}>`);
    nd.targs = list;
    this.insts.set(key, nd);
    const env = { names, inst: new Map([[d, nd]]) };
    this.aside(() => this.defineClass(nd, env), { scopes: [], ctx: this.newCtx({}) });
    return nd;
  }
  /** The version of a function template for these arguments, or null if they don't fit. */
  deduce(F, rs, targs) {
    const { tparams, params } = F.node;
    const names = new Map(F.env?.names);
    const own = new Map();
    tparams.forEach((p, i) => targs?.[i] && own.set(p.name, this.templateArg(p, targs[i], F.node)));
    const bind = (name, v) => {
      const old = own.get(name);
      if (old) return targs?.length ? true : old.cv !== undefined ? old.cv === v.cv : same(old.t, v.t);
      own.set(name, v);
      return true;
    };
    const isParam = (name) => tparams.some((p) => p.name === name);
    const match = (pt, at, byRef) => {
      if (!pt.dep) return true;
      switch (pt.k) {
        case 'tp': return !isParam(pt.name) || bind(pt.name, { t: byRef ? (pt.c ? plain(at) : at) : plain(at.k === 'arr' ? ptr(at.of) : at) });
        case 'ref': return match(pt.to, at, true);
        case 'ptr': {
          const x = at.k === 'arr' ? ptr(at.of) : at;
          return x.k === 'ptr' && match(pt.to, x.to, true);
        }
        case 'arr':
          if (at.k !== 'arr' || !match(pt.of, at.of, true)) return false;
          return pt.n?.k !== 'id' || !isParam(pt.n.name) || bind(pt.n.name, { cv: at.n, t: uintT() });
        case 'tcls':
          if (at.k !== 'cls' || at.d.of !== pt.d) return false;
          return pt.args.every((a, i) => (a.t ? match(a.t, at.d.targs[i].t, true) : a.e.k !== 'id' || !isParam(a.e.name) || bind(a.e.name, at.d.targs[i])));
        case 'fn': return at.k === 'fn' && at.params.length === pt.params.length && match(pt.ret, at.ret, true) && pt.params.every((p, i) => match(p, at.params[i], true));
      }
      return true;
    };
    for (let i = 0; i < rs.length && i < params.length; i++) {
      if (rs[i].list || rs[i].t.k === 'overload') continue;
      if (!match(params[i].t, rs[i].t.k === 'null' ? ptr(VOID) : rs[i].t, false)) return null;
    }
    const env = { names, inst: new Map(F.env?.inst) };
    for (const [k, v] of own) names.set(k, v);
    for (const p of tparams) {
      if (own.has(p.name)) continue;
      if (!p.def) return null;
      const v = this.aside(() => this.templateArg(p, p.def, F.node), { tenv: env });
      own.set(p.name, v);
      names.set(p.name, v);
    }
    const key = tparams.map((p) => { const v = own.get(p.name); return v.cv !== undefined ? v.cv : typeKey(v.t); }).join();
    F.made ??= new Map();
    if (F.made.size > 200 && !F.made.has(key)) throw this.err('too many versions of a template', F.node);
    if (!F.made.has(key)) F.made.set(key, { ...F, params: undefined, ret: undefined, env, of: F, js: `${F.js}$T${F.made.size}`, done: false, busy: false, queued: false });
    return F.made.get(key);
  }

  enumerators(d) {
    if (this.enums?.has(d)) return this.enums.get(d);
    const map = new Map();
    (this.enums ??= new Map()).set(d, map);
    const t = { k: 'enum', d };
    let next = 0;
    const declareIn = new Map();
    let least = 0;
    let most = 0;
    for (const m of d.members) {
      if (m.value) {
        this.scopes.push(declareIn);
        try {
          const v = this.constValue(m.value);
          if (v === undefined) throw this.err(`enumerator value for '${m.name}' is not an integer constant`, m.value);
          next = Math.trunc(v);
        } finally {
          this.scopes.pop();
        }
      }
      if (map.has(m.name)) throw this.err(`redefinition of '${m.name}'`, m);
      map.set(m.name, { cv: next, t, name: m.name });
      declareIn.set(m.name, { cv: next, t: intT() });
      least = Math.min(least, next);
      most = Math.max(most, next);
      next++;
    }
    if (!d.under) d.under = most > (target.wide ? 2147483647 : 65535) || least < (target.wide ? -2147483648 : -32768) || (most > 32767 && !target.wide && least < 0) ? 'i32' : most > 32767 && !target.wide ? 'u16' : undefined;
    return map;
  }
  enumDecl(d) {
    const map = this.enumerators(d);
    if (d.scoped) return;
    for (const m of d.members) this.declare(m.name, map.get(m.name), m);
  }

  // ---------- memory

  /** What the sketch really uses: { syms, texts }. A function that is never called doesn't count. */
  reached() {
    const all = seen();
    const queue = [this.root];
    const add = (F) => {
      if (F?.seen && !all.funcs.has(F)) {
        all.funcs.add(F);
        queue.push(F.seen);
      }
    };
    for (const name of ['setup', 'loop', 'serialEvent']) this.funcs.get(name)?.forEach(add);
    for (const I of this.classes.values()) for (const F of [...[...I.methods.values()].flat(), I.dtor]) if (F?.slot || F?.kind === 'dtor') add(F);
    for (let s; (s = queue.pop()); ) {
      s.syms.forEach((x) => all.syms.add(x));
      s.texts.forEach((x) => all.texts.add(x));
      s.funcs.forEach(add);
    }
    return all;
  }
  slotCount(d) {
    const names = new Set();
    for (let x = d; x; x = this.classes.get(x)?.base) for (const list of this.classes.get(x)?.methods.values() ?? []) for (const F of list) if (F.slot) names.add(F.slot);
    if (!this.objBase(d)) return names.size;
    for (const n of [WRITE, WRITE_ALL]) names.delete(n);
    return names.size + 4; // those of Print
  }
  /** Bytes of global variables, the way the compiler adds them up. code: the translated sketch. */
  globalBytes(code) {
    const { syms, texts } = this.reached();
    let n = 0;
    for (const s of syms) {
      if (!s.global || s.progmem || (s.cv !== undefined && !s.box)) continue;
      if (target.wide && s.t.c) continue; // constants stay in flash there
      n += s.ref ? 2 : isObj(s.t) ? this.objBytes(s.t) : layout(s.t)[0];
    }
    // the table with the virtual functions of a class, if there are objects of exactly this class
    if (!target.wide) {
      const made = new Set(Array.from(code.matchAll(/new (C_[\w$]+)\(/g), (m) => m[1]));
      for (const I of this.classes.values()) if (I.d.vtable && made.has(I.js)) n += 4 + 2 * this.slotCount(I.d);
    }
    if (!target.wide) for (const t of texts) n += t.length + 1;
    return n;
  }

  // ---------- classes

  jsClass(d) {
    let js = this.jsNames.get(d);
    if (!js) {
      const base = `C_${safeName(d.name ?? 'unnamed').replace(/\$[0-9a-f]{2}/g, '_')}`;
      js = base;
      for (let i = 2; this.takenNames.has(js); i++) js = `${base}_${i}`;
      this.takenNames.add(js);
      this.jsNames.set(d, js);
    }
    return js;
  }
  info(d, node) {
    const I = this.classes.get(d);
    if (!I) throw this.err(`'${d.name}' is declared, but the simulator hasn't seen what is in it yet — put the whole ${d.kind} above this line`, node ?? d);
    return I;
  }
  raw(d) {
    this.rawClasses.add(d);
  }
  derives(d, base) {
    for (let x = d; x; x = this.classes.get(x)?.base) if (x === base) return true;
    return false;
  }
  /** The library class (Print) that a class of the sketch comes from, or null. */
  objBase(d) {
    for (let x = d; x; x = this.classes.get(x)?.base) if (this.classes.get(x)?.baseObj) return this.classes.get(x).baseObj;
    return null;
  }
  /** Does this call mean a function of Print, and not one of the class itself? own: the functions of the class with this name. */
  meansPrint(d, name, own, args) {
    const base = this.objBase(d);
    if (!base || !this.objMethod({ name: base }, name)) return false;
    if (!own) return true;
    if (name !== 'write') return false;
    let using = false; // "using Print::write;"
    for (let x = d; x; x = this.classes.get(x)?.base) using ||= !!(x.of ?? x).usings?.has('write');
    if (!using || own.some((F) => F.node.params.length === args.length && args.length === 2)) return false;
    if (args.length !== 1) return true;
    const r = this.decay(this.expr(args[0]));
    return isCharPtr(r.t) && !r.zero;
  }
  /** Is type b the base class of type t (or the same)? */
  isBase(b, t) {
    if (isCls(b) && isCls(t)) return this.derives(t.d, b.d);
    if (isObj(b) && isObj(t)) return this.env.derives(t.name, b.name);
    if (isObj(b) && isCls(t)) {
      for (let I = this.classes.get(t.d); I; I = I.base && this.classes.get(I.base)) if (I.baseObj) return this.env.derives(I.baseObj, b.name);
    }
    return false;
  }

  defineClass(d, env) {
    const C = this.jsClass(d);
    const I = { d, env, js: C, base: null, baseObj: null, fields: new Map(), statics: new Map(), methods: new Map(), ctors: [], dtor: null, convs: [], anon: [], dyn: false, pures: new Map() };
    Object.assign(d, { size: undefined, fields: I.fields, vtable: false, baseD: null, prints: false });
    this.aside(() => {
      if (d.base) {
        const b = this.ty(d.base);
        if (isCls(b)) {
          const B = this.info(b.d);
          I.base = b.d;
          d.baseD = b.d;
          d.vtable = b.d.vtable;
          I.pures = new Map(B.pures);
          if (b.d.kind === 'union') throw this.err(`a union can't be a base class`, d);
        } else if (isObj(b) && this.env.meta(b.name)?.inherit) {
          I.baseObj = b.name;
          d.vtable = true;
          d.prints = true;
          I.pures.set(WRITE, 'write'); // print() needs it, see $.printer()
        }
        else throw this.err(`'${typeName(b)}' can't be used as a base class in the simulator`, d);
      }
      this.classes.set(d, I);
      this.ctx = this.newCtx({ cls: d });
      this.scopes = [];
      for (const m of d.members) this.attempt(() => this.addMember(I, m));
      for (const { node, order } of this.outside.get(d.of ?? d) ?? []) this.attempt(() => this.addOutside(I, node, order));
      this.finishClass(I);
    }, { tenv: env });
    const queue = [...I.ctors, ...[...I.methods.values()].flat(), ...I.convs, ...(I.dtor ? [I.dtor] : [])];
    for (const F of queue) if (F.node.body && !F.node.tparams && (!env || F.slot)) this.todo.push(F);
  }
  addMember(I, m) {
    const { d } = I;
    const taken = (name) => I.fields.has(name) || I.statics.has(name);
    switch (m.k) {
      case 'enum':
        if (!m.d.scoped) for (const [name, sym] of this.enumerators(m.d)) I.statics.set(name, sym);
        else this.enumerators(m.d);
        return;
      case 'field': {
        const t = this.ty(m.t);
        const name = m.name ?? `$a${I.anon.length}`;
        if (taken(name) || I.methods.has(name)) throw this.err(`redeclaration of '${d.name}::${name}'`, m);
        if (t.k === 'void') throw this.err(`variable '${name}' declared void`, m);
        if (t.k === 'auto') throw this.err(`'${name}' needs a type: auto doesn't work for the variables of a ${d.kind}`, m);
        if (t.k === 'arr' && t.n === null) throw this.err(`array '${name}' needs a size here`, m);
        const inner = isCls(t) ? t.d : t.k === 'arr' && isCls(t.of) ? t.of.d : null;
        if (inner && (inner === d || !this.classes.has(inner))) throw this.err(`'${name}' has the type '${inner.name}', which is not complete here — use a pointer: ${inner.name}* ${name};`, m);
        let clash = false;
        for (let b = I.base; b; b = this.info(b).base) clash ||= this.info(b).fields.has(name);
        const f = { name, js: `f_${name}${clash ? `$${String(d.id)}` : ''}`, t: t.k === 'ref' ? t.to : t, ref: t.k === 'ref' && !isWhole(t.to), init: m.init, access: m.access, owner: d, mutable: m.mutable, node: m };
        if (m.bits) {
          f.bits = this.constInt(m.bits, 'the number of bits');
          if (!isInt(t) || f.bits < 0 || f.bits > layout(t)[0] * 8) throw this.err(`bit-field '${name}' can't have ${f.bits} bits`, m);
        }
        if (!m.name) I.anon.push(f);
        I.fields.set(name, f);
        return;
      }
      case 'static': {
        if (taken(m.name)) throw this.err(`redeclaration of '${d.name}::${m.name}'`, m);
        this.staticMember(I, m);
        return;
      }
      case 'method': case 'ctor': case 'dtor': {
        const F = this.newMethod(I, m.fn, m.access);
        const list = F.kind === 'ctor' ? I.ctors : F.kind === 'conv' ? I.convs : I.methods.get(F.name) ?? [];
        if (F.kind === 'dtor') {
          I.dtor = F;
          return;
        }
        if (list.some((G) => G.key === F.key && !!G.isConst === !!F.isConst)) throw this.err(`'${d.name}::${F.name}' is there twice with the same parameters`, m);
        if (F.kind === 'fn') {
          if (taken(F.name)) throw this.err(`'${F.name}' is already the name of a variable in ${d.name}`, m);
          I.methods.set(F.name, list);
          this.virtual(I, F);
        }
        F.js += list.length ? `$${list.length}` : '';
        list.push(F);
      }
    }
  }
  newMethod(I, node, access) {
    const kind = node.kind;
    node.order ??= this.order;
    const part = kind === 'ctor' ? '$ctor' : kind === 'dtor' ? '$dtor' : kind === 'conv' ? `$conv${I.convs.length}` : `$${safeName(node.name)}`;
    return {
      node, name: node.name, d: I.d, kind, access, key: paramKey(node.params) + (node.tparams ? '<>' : ''), order: this.order, js: I.js + part, env: I.env,
      isStatic: !!node.isStatic, isConst: !!node.isConst, explicit: !!node.explicit, implicit: !!node.isDefault,
    };
  }
  /** Virtual functions are called through the object, so that a derived class can replace them. */
  virtual(I, F) {
    let over = null;
    for (let b = I.base; b && !over; b = this.info(b).base) {
      over = this.info(b).methods.get(F.name)?.find((G) => G.slot && G.key === F.key && G.isConst === F.isConst) ?? null;
    }
    if (F.node.override && !over && !I.baseObj) throw this.err(`'${I.d.name}::${F.name}()' is marked override, but the base class has no such virtual function`, F.node);
    if (F.name === 'write' && !F.isStatic && this.objBase(I.d)) {
      const ps = F.node.params;
      if (ps.length === 1 && nk(this.ty(ps[0].t)) === 'u8') F.slot = WRITE;
      else if (ps.length === 2) F.slot = WRITE_ALL;
    }
    if (over) F.slot = over.slot;
    else if (F.node.virtual && !F.slot) F.slot = `$v_${safeName(F.name)}$${++this.count}`;
    if (!F.slot) return;
    I.d.vtable = true;
    F.pure = !!F.node.pure;
    if (F.pure) I.pures.set(F.slot, F.name);
    else I.pures.delete(F.slot);
  }
  staticMember(I, m) {
    const t = this.ty(m.t);
    const sym = { js: `${I.js}$s_${m.name}`, t, node: m, isStatic: true, global: true, access: m.access, owner: I.d, name: m.name };
    I.statics.set(m.name, sym);
    if (m.init) this.defineStatic(sym, { ...m, t: m.t });
    else sym.missing = true;
  }
  /** The variable itself: "int Foo::count = 0;" or a constant inside the class. */
  defineStatic(sym, d) {
    const v = this.variable(d, {}, sym.js);
    Object.assign(sym, v.sym, { js: sym.js, missing: false, access: sym.access, owner: sym.owner, global: true });
    this.globalList.push(`let ${sym.js} = ${v.dyn ? (isWhole(this.leaf(sym.t)) ? 'null' : this.zero(sym.t, d)) : v.value};`);
    if (v.dyn) this.lateInit.push(`${this.line(d)}${sym.js} = ${v.value};`);
  }
  addOutside(I, node, order) {
    const key = paramKey(node.params) + (node.tparams ? '<>' : '');
    const list = node.kind === 'ctor' ? I.ctors : node.kind === 'dtor' ? (I.dtor ? [I.dtor] : []) : node.kind === 'conv' ? I.convs : I.methods.get(node.name) ?? [];
    const all = list.filter((F) => !F.node.body);
    const F = all.find((G) => (G.key === key || node.kind === 'dtor') && G.isConst === !!node.isConst) ?? (all.length === 1 && I.env && all[0].node.params.length === node.params.length ? all[0] : null);
    if (!F) {
      if (list.some((G) => G.key === key && G.node.body)) throw this.err(`redefinition of '${I.d.name}::${node.name}()'`, node);
      throw this.err(`no declaration matches '${I.d.name}::${node.name}(${node.params.map((p) => typeName(p.t)).join(', ')})'${list.length ? ' — its parameters must be the same as inside the class' : ` — add it to the ${I.d.kind} first`}`, node);
    }
    F.defs = F.node.params.map((p) => p.def);
    F.node = { ...node, virtual: F.node.virtual, isStatic: F.isStatic };
    F.order = Math.max(F.order, order);
    if (I.env && node.tnames) {
      // template <class U> void Box<U>::add(U x): U is the T of the class
      const names = new Map(I.env.names);
      node.tnames.forEach((p, i) => I.d.targs[i] && names.set(p.name, I.d.targs[i]));
      F.env = { names, inst: I.env.inst };
    }
  }
  finishClass(I) {
    const { d } = I;
    if (d.kind === 'union') this.raw(d);
    const B = I.base && this.info(I.base);
    I.dyn = !!B && this.hasCtor(B);
    I.dtorAll = !!I.dtor || !!B?.dtorAll;
    for (const f of I.fields.values()) {
      const inner = isCls(f.t) ? f.t.d : f.t.k === 'arr' && isCls(this.leaf(f.t)) ? this.leaf(f.t).d : null;
      if (inner) {
        if (this.hasCtor(this.info(inner))) I.dyn = true;
        if (this.info(inner).dtorAll) I.dtorAll = true;
      }
      if (!f.init) continue;
      this.attempt(() => {
        this.dyn = false;
        const temps = this.ctx.temps;
        const v = f.ref ? null : this.initial(plain(f.t), { init: f.init }, f.node);
        if (v === null || this.dyn || v.includes('yield') || this.ctx.temps !== temps) {
          f.late = true;
          I.dyn = true;
        } else f.value = v;
      });
    }
    I.aggregate = !I.ctors.length && !I.base && !I.baseObj && !d.vtable && ![...I.fields.values()].some((f) => f.access !== 'public');
  }
  leaf(t) {
    while (t.k === 'arr') t = t.of;
    return t;
  }
  hasCtor(I) {
    return I.ctors.length > 0 || I.dyn;
  }

  /** What `name` is in class d or the classes it comes from: { field }, { sym }, { methods } or null. */
  member(d, name, node) {
    for (let x = d; x; ) {
      const I = this.info(x, node);
      const f = I.fields.get(name);
      const s = !f && I.statics.get(name);
      const m = !f && !s && I.methods.get(name);
      if (f || s || m) {
        if (node) this.allowed(f ? f.access : s ? s.access : m.every((F) => F.access === 'private') ? 'private' : m.every((F) => F.access !== 'public') ? 'protected' : 'public', x, name, node);
        if (s?.missing && node) throw this.err(`'${x.name}::${name}' is declared but never defined — add this below the ${x.kind}: ${typeName(s.t)} ${x.name}::${name};`, node);
        return f ? { field: f } : s ? { sym: s } : { methods: m };
      }
      for (const a of I.anon) {
        const inner = this.member(a.t.d, name);
        if (inner?.field) return { field: { ...inner.field, js: `${a.js}.${inner.field.js}`, via: a.js, last: inner.field.js } };
      }
      x = I.base;
    }
    return null;
  }
  fieldPlace(o, f, e) {
    if (f.via) return super.fieldPlace({ ...o, c: `${o.c}.${f.via}` }, { ...f, js: f.last, via: undefined }, e);
    return super.fieldPlace(o, f, e);
  }
  allowed(access, owner, name, node) {
    if (!access || access === 'public') return;
    for (let d = this.ctx.cls; d; d = d.outer) if (d === owner || (access === 'protected' && this.derives(d, owner))) return;
    if (this.info(owner).d.friends) return;
    throw this.err(`'${owner.name}::${name}' is ${access} — it can only be used inside the class`, node);
  }
  memberNames(d) {
    const out = [];
    for (let x = d; x; x = this.classes.get(x)?.base) {
      const I = this.classes.get(x);
      if (I) out.push(...I.fields.keys(), ...I.statics.keys(), ...I.methods.keys());
    }
    return out.filter((n) => !n.startsWith('$') && !n.startsWith('operator'));
  }
  methods(d, name) {
    return this.member(d, name)?.methods ?? null;
  }
  /** Functions of the class we are in (or of Class:: when that is written) → { list, self } */
  ownMethods(f) {
    const from = f.q ? this.ty(f.q).d : this.ctx.cls;
    for (let d = from; d; d = f.q ? null : d.outer) {
      const m = this.classes.has(d) ? this.member(d, f.name, f.q ? f : undefined) : null;
      if (m?.methods) return { list: m.methods, self: this.ctx.self && this.derives(this.ctx.cls, d) ? { c: '$this', t: this.ctx.self, pure: true } : null };
      if (m) return null;
    }
    return null;
  }
  self(e) {
    if (!this.ctx.self) throw this.err(`'this' can only be used inside a function of a class`, e);
    this.dyn = true;
    return { c: '$this', t: ptr(this.ctx.self) };
  }
  selfObject(e) {
    if (!this.ctx.self) throw this.err(`'${e.name}' belongs to an object, so it can't be used here`, e);
    this.dyn = true;
    return { pre: '', c: '$this', t: this.ctx.self };
  }

  callMethod(list, self, args, e, name, direct) {
    const { F, rs } = this.pick(list, args, name, e, e.f?.targs, !!self?.t.c);
    if (!F.isStatic && !self) throw this.err(`cannot call '${F.d.name}::${name}()' without an object`, e);
    return this.invoke(F, self, self?.pure, this.passArgs(F, args, rs, e), e, direct);
  }
  invoke(F, self, pure, args, node, direct) {
    this.allowed(F.access, F.d, F.name, node);
    this.reach(F, node);
    if (F.isStatic) return this.result(`(yield* ${F.js}(${args.join(', ')}))`, F.ret);
    if (F.slot && !direct) {
      const [pre, o] = this.hold(self.c, pure);
      return this.result(`(${pre}yield* ${o}.${F.slot}(${[o, ...args].join(', ')}))`, F.ret);
    }
    if (F.pure) throw this.err(`'${F.d.name}::${F.name}()' has no body (= 0)`, node);
    return this.result(`(yield* ${F.js}(${[self.c, ...args].join(', ')}))`, F.ret);
  }
  memberCall(f, args, e, stmt) {
    const o = this.objectOf(f);
    if (isCls(o.t)) {
      const m = this.member(f.q ?? o.t.d, f.name, f);
      if (!f.q && (!m || m.methods) && this.meansPrint(o.t.d, f.name, m?.methods, args)) return this.objCall({ ...o, t: { k: 'obj', name: this.objBase(o.t.d) } }, f, args, e, stmt);
      if (m?.methods) return this.callMethod(m.methods, { c: o.c, t: o.t, pure: isPure(f.obj) && !f.arrow }, args, e, f.name, !!f.q);
      if (m) return this.callThrough(this.expr(f), e, f.name);
      throw this.err(`'${typeName(plain(o.t))}' has no member named '${f.name}'${this.didYouMean(f.name, this.memberNames(o.t.d))}`, f);
    }
    if (isObj(o.t)) return this.objCall(o, f, args, e, stmt);
    if (o.t.k === 'String') return this.stringMethod(f, o, args, e, stmt);
    if (isCharPtr(o.t) || (o.t.k === 'arr' && o.t.of.k === 'char')) throw this.err(`char text has no functions of its own — use strlen(), strcmp()… or put it in a String`, f);
    throw this.err(`request for member '${f.name}' in something that is not an object (${typeName(o.t)})`, f);
  }

  // making and converting objects

  construct(t, rs, nodes, node, explicit = false) {
    const I = this.info(t.d, node);
    if (I.pures.size) throw this.err(`'${t.d.name}' can't be made into an object: ${[...I.pures.values()][0]}() has no body yet (= 0)`, node);
    this.dyn = true;
    const one = rs.length === 1 && !rs[0].list && (same(rs[0].t, t) || this.isBase(t, rs[0].t)) ? rs[0] : null;
    if (one && !this.copyCtor(one, t)) return one.tmp && same(one.t, t) ? one.c : `new ${I.js}().$set(${one.c})`;
    if (!I.ctors.length) {
      if (!rs.length) {
        if (!I.dyn) return `new ${I.js}()`;
        const F = this.defaultCtor(I);
        this.reach(F, node);
        return `(yield* ${F.js}(new ${I.js}()))`;
      }
      if (I.aggregate && (target.wide || rs.length === 1 && rs[0].list)) return this.aggregate(t, { k: 'initlist', items: nodes, at: node.at ?? node }, node);
      throw this.err(`no matching function for call to '${t.d.name}::${t.d.name}(${rs.map((r) => (r.list ? '{…}' : typeName(plain(r.t)))).join(', ')})'${I.aggregate ? ` — give ${t.d.name} a constructor, or use { }` : ''}`, node);
    }
    const F = this.pickFor(I.ctors, rs, nodes, t.d.name, node);
    this.allowed(F.access, t.d, t.d.name, node);
    if (F.explicit && !explicit) throw this.err(`the constructor of '${t.d.name}' is explicit — write ${t.d.name} x(...)`, node);
    this.reach(F, node);
    return `(yield* ${F.js}(${[`new ${I.js}()`, ...this.passArgs(F, nodes, rs, node)].join(', ')}))`;
  }
  /** A class without a constructor that still has something to do for a new object. */
  defaultCtor(I) {
    I.auto ??= { node: { params: [], inits: null, body: null, at: I.d.at, ret: VOID }, name: I.d.name, d: I.d, kind: 'ctor', order: this.order, js: `${I.js}$ctor`, env: I.env, implicit: true };
    return I.auto;
  }
  noArgCtor(I, node) {
    if (!I.ctors.length) return this.defaultCtor(I);
    const F = I.ctors.find((G) => this.fits(G, 0));
    if (!F) throw this.err(`'${I.d.name}' has no constructor without arguments, so give it its values here`, node);
    return F;
  }
  /** Code that calls the user's own copy constructor, or null when copying is just copying. */
  copyCtor(r, t = plain(r.t)) {
    const I = this.info(t.d);
    const F = I.ctors.find((G) => G.node.params.length === 1 && this.sig(G).params[0].t.k === 'ref' && same(G.params[0].t.to, t) && !G.implicit);
    if (!F) return null;
    this.reach(F, F.node);
    this.dyn = true;
    return `(yield* ${F.js}(new ${I.js}(), ${r.c}))`;
  }
  copyOf(r) {
    if (r.tmp) return r.c;
    return this.copyCtor(r) ?? `new ${this.jsClass(r.t.d)}().$set(${r.c})`;
  }
  canConstruct(r, to) {
    const I = this.classes.get(to.d);
    return !!I && I.ctors.some((F) => !F.explicit && this.fits(F, 1) && !F.node.tparams && !isWhole(this.sig(F).params[0].t.to ?? T('int')) && this.rank(r, F.params[0].t) < 5);
  }
  convertingCtor(r, to, node) {
    if (!this.canConstruct(r, to)) return null;
    return this.construct(plain(to), [r], [node], node);
  }
  findConv(r, to) {
    let found = null;
    for (let d = r.t.d; d && !found; d = this.classes.get(d)?.base) {
      const convs = this.classes.get(d)?.convs ?? [];
      found = convs.find((F) => same(this.sig(F).ret.k === 'ref' ? F.ret.to : F.ret, to)) ?? (isNum(to) ? convs.find((F) => isNum(this.sig(F).ret)) : null);
    }
    return found ?? null;
  }
  canConvert(r, to) {
    return !!this.findConv(r, to);
  }
  userConvert(r, to, node) {
    const F = this.findConv(r, to);
    return F ? this.invoke(F, r, false, [], node) : null;
  }

  ctorInits(F) {
    const I = this.info(F.d);
    const { node } = F;
    let out = '';
    const inits = [...(node.inits ?? [])];
    const other = inits.find((x) => (x.t && isCls(this.ty(x.t)) && this.ty(x.t).d === F.d) || x.name === (F.d.of ?? F.d).name);
    if (other) {
      const G = this.pick(I.ctors, other.args ?? other.init.items, F.d.name, other);
      this.reach(G.F, other);
      return `yield* ${G.F.js}(${['$this', ...this.passArgs(G.F, other.args ?? other.init.items, G.rs, other)].join(', ')});`;
    }
    if (I.base) {
      const B = this.info(I.base);
      const x = inits.find((y) => (y.t && isCls(this.ty(y.t)) && this.ty(y.t).d === I.base) || y.name === (I.base.of ?? I.base).name);
      if (x) inits.splice(inits.indexOf(x), 1);
      if (this.hasCtor(B)) {
        const args = x ? x.args ?? x.init.items : [];
        const list = B.ctors.length ? B.ctors : [this.defaultCtor(B)];
        if (!args.length && !B.ctors.some((G) => this.fits(G, 0)) && B.ctors.length) throw this.err(`the constructor of the base class '${I.base.name}' needs arguments: ${F.d.name}(...) : ${I.base.name}(...)`, x ?? node);
        const G = this.pick(list, args, I.base.name, x ?? node);
        this.reach(G.F, node);
        out += `yield* ${G.F.js}(${['$this', ...this.passArgs(G.F, args, G.rs, x ?? node)].join(', ')});`;
      }
    }
    for (const x of inits) if (!x.name || !I.fields.has(x.name)) throw this.err(`'${F.d.name}' has no variable named '${x.name ?? typeName(x.t)}' of its own to set here`, x);
    for (const f of I.fields.values()) {
      const x = inits.find((y) => y.name === f.name);
      const c = `$this.${f.js}`;
      if (f.ref) {
        const e = x ? (x.args ?? x.init.items)[0] : f.init;
        if (!e) throw this.err(`the reference '${f.name}' has to be set in the list after the constructor's ( )`, node);
        const p = this.place(e);
        if (!same(p.t, f.t)) throw this.err(`cannot bind '${typeName(ref(f.t))}' to a '${typeName(p.t)}'`, x ?? node);
        out += `${c} = ${p.pre ? `(${p.pre}${p.ptr()})` : p.ptr()};`;
        continue;
      }
      if (x) {
        const v = x.args && f.t.k === 'arr' && x.args.length ? null : this.initial(plain(f.t), x.args ? { args: x.args } : { init: x.init }, x);
        if (v === null) throw this.err(`set the array '${f.name}' with { } or inside the constructor`, x);
        out += `${c} = ${f.bits !== undefined ? this.cutBits(v, f) : v};`;
      } else if (f.late) out += `${c} = ${this.initial(plain(f.t), { init: f.init }, f.node)};`;
      else if (!f.init) out += this.fieldCtor(f, c, node);
    }
    return out;
  }
  cutBits(v, f) {
    return `(${v}&${2 ** f.bits - 1})`;
  }
  /** Runs the constructor of a field that is an object (or an array of them). */
  fieldCtor(f, c, node) {
    const el = this.leaf(f.t);
    if (isObj(el)) {
      if (this.objNeedsArgs(el)) throw this.err(`'${f.name}' needs its values in the list after the constructor's ( ): ... : ${f.name}(...)`, node);
      return '';
    }
    if (!isCls(el)) return '';
    const I = this.info(el.d);
    if (!this.hasCtor(I)) return '';
    const G = this.noArgCtor(I, node);
    this.reach(G, node);
    const args = this.passArgs(G, [], [], node);
    if (f.t.k !== 'arr') return `yield* ${G.js}(${[c, ...args].join(', ')});`;
    return `for (const $o of ${c}${f.t.of.k === 'arr' ? '.flat(9)' : ''}) yield* ${G.js}(${['$o', ...args].join(', ')});`;
  }
  dtorRest(d) {
    const I = this.info(d);
    let out = '';
    for (const f of [...I.fields.values()].reverse()) if (isCls(f.t) && this.info(f.t.d).dtorAll) out += `yield* $.del($this.${f.js}, false);`;
    if (I.base && this.info(I.base).dtorAll) out += `yield* $.delAs(${this.jsClass(I.base)}, $this);`;
    return out;
  }
  destroyer(d) {
    return this.info(d).dtorAll;
  }

  // ---------- first values

  zero(t, node) {
    const k = nk(t);
    if (k) return k === 'bool' ? 'false' : '0';
    switch (t.k) {
      case 'String': return '""';
      case 'arr': return this.arrayValue(t, null, node);
      case 'cls': return `new ${this.info(t.d, node).js}()`;
      case 'obj': return this.objZero(t, node);
      case 'void': return 'undefined';
    }
    return 'null';
  }
  /** The same for a field. An array of objects is only made here: fieldCtor() runs their constructors. */
  blank(t, node) {
    const el = this.leaf(t);
    if (t.k !== 'arr' || !isCls(el)) return this.zero(t, node);
    const dims = [];
    for (let x = t; x.k === 'arr'; x = x.of) dims.push(x.n);
    return `$.objects([${dims.join(', ')}], () => new ${this.info(el.d, node).js}())`;
  }
  /** The value a new variable of type t gets from "= e" or "{ … }" (init), "( … )" (args) or nothing. */
  initial(t, { init, args }, node) {
    if (t.k === 'arr') {
      if (args) throw this.err('arrays must be initialized with { ... }', node);
      return this.arrayValue(t, init, node);
    }
    const list = init?.k === 'initlist' ? init : null;
    if (list?.items.some((x) => x.k === 'named') && !isCls(t)) throw this.err('names in { } only work for a struct', list);
    if (isCls(t)) {
      if (args) return this.construct(t, args.map((a) => this.argValue(a)), args, node, true);
      if (!init) return this.construct(t, [], [], node);
      if (!list) return this.convert(this.expr(init), t, init);
      const I = this.info(t.d, node);
      if (I.ctors.length) return this.construct(t, list.items.map((a) => this.argValue(a)), list.items, list, !!list.direct);
      if (list.items.length === 1 && list.items[0].k !== 'initlist' && list.items[0].k !== 'named') {
        const r = this.expr(list.items[0]);
        if (isCls(r.t) && (same(r.t, t) || this.isBase(t, r.t))) return this.convert(r, t, list);
      }
      return this.aggregate(t, list, node);
    }
    if (isObj(t)) {
      if (args || !init) return this.makeObj(t, args ?? [], node).c;
      if (list) return this.makeObj(t, list.items, node).c;
      return this.convert(this.expr(init), t, init);
    }
    const from = args ?? list?.items;
    if (from) {
      if (!from.length) return this.zero(t, node);
      if (t.k === 'String') return this.makeString(from.map((a) => this.expr(a)), from, node).c;
      if (from.length !== 1) throw this.err(`a '${typeName(t)}' takes one value, not a list of ${from.length}`, node);
      if (from[0].k === 'initlist') return this.initial(t, { init: from[0] }, node);
      const r = this.expr(from[0]);
      if (list && r.cv !== undefined && isInt(t) && isNum(r.t) && lit(r.cv, t).cv !== r.cv) throw this.err(`narrowing: ${r.cv} doesn't fit in a '${typeName(t)}'`, from[0]);
      return this.convert(r, t, from[0]);
    }
    return init ? this.convert(this.expr(init), t, init) : this.zero(t, node);
  }

  /** Point p = { 1, 2 }; */
  aggregate(t, list, node) {
    const src = { items: list.items, i: 0 };
    const c = this.aggregateFrom(t, src, list);
    if (src.i < list.items.length) throw this.err(`too many initializers for '${typeName(t)}'`, list.items[src.i]);
    return c;
  }
  aggregateFrom(t, src, node) {
    const I = this.info(t.d, node);
    if (!I.aggregate) throw this.err(`'${typeName(t)}' can't be set with { } because it has ${I.base ? 'a base class' : I.ctors.length ? 'a constructor' : 'private or virtual members'} — give it a constructor`, node);
    const fields = [...I.fields.values()];
    if (!target.wide && src.items.length && fields.some((f) => f.init)) {
      throw this.err(`on the Uno (C++11) a ${t.d.kind} with values of its own ("${fields.find((f) => f.init).name} = …") can't be set with { } — leave those values out or give it a constructor`, node);
    }
    const vals = [];
    for (let k = 0; k < fields.length && src.i < src.items.length; k++) {
      let it = src.items[src.i];
      if (it.k === 'named') {
        k = fields.findIndex((f) => f.name === it.name);
        if (k < 0) throw this.err(`'${typeName(t)}' has no member named '${it.name}'`, it);
        src.items = src.items.with(src.i, it.e);
        it = it.e;
      }
      vals[k] = this.take(fields[k].t, src, node);
      if (fields[k].bits !== undefined) vals[k] = this.cutBits(vals[k], fields[k]);
      if (t.d.kind === 'union') break;
    }
    const made = this.construct(t, [], [], node);
    if (!vals.length) return made;
    return `${made}.$fill(${Array.from(vals, (v) => v ?? 'undefined').join(', ')})`;
  }
  /** The next value of type t from a { } list, where inner braces may be left out. */
  take(t, src, node) {
    const it = src.items[src.i];
    const type = plain(t);
    if (it.k !== 'initlist' && t.k === 'arr' && !(it.k === 'str' && isByte(t.of))) return this.arrayFrom(type, src, node);
    if (it.k !== 'initlist' && isCls(t) && this.info(t.d).aggregate) {
      const r = this.expr(it);
      if (!isCls(r.t)) return this.aggregateFrom(type, src, node);
    }
    src.i++;
    return this.initial(type, { init: it }, it);
  }

  arrayValue(t, init, node) {
    const el = this.leaf(t);
    if (init?.k === 'initlist' && init.items.length === 1 && init.items[0].k === 'str' && isByte(t.of)) init = init.items[0];
    if (init?.k === 'str') {
      if (t.of.k === 'arr' || !isByte(t.of)) throw this.err('a text string can only initialize a char array', init);
      if (init.v.length > t.n) throw this.err(`initializer-string is too long: it needs ${init.v.length + 1} chars, but the array has ${t.n}`, init);
      return `$.carr(${t.n}, ${JSON.stringify(init.v)}, ${arrayOf(nk(t.of))})`;
    }
    const dims = [];
    for (let x = t; x.k === 'arr'; x = x.of) dims.push(x.vla ?? x.n);
    if (!init) {
      if (isWhole(el)) return this.manyObjects(el, dims, node);
      const ctor = arrayOf(nk(el));
      if (ctor) return dims.length === 1 ? `new ${ctor}(${dims[0]})` : `$.grid(new ${ctor}(${dims.join('*')}), [${dims.join(', ')}])`;
      return `$.filled([${dims.join(', ')}], ${this.zero(el, node)})`;
    }
    if (init.k !== 'initlist') {
      const r = this.expr(init);
      if (r.t.k === 'arr' && same(r.t, t) && r.tmp) return r.c;
      throw this.err('arrays must be initialized with { ... }', init);
    }
    if (t.vla) throw this.err(`an array whose size is only known later can't have values in { }`, init);
    const src = { items: init.items, i: 0 };
    const c = this.arrayFrom(t, src, init);
    if (src.i < src.items.length) throw this.err(`too many initializers for '${typeName(t)}'`, src.items[src.i]);
    return c;
  }
  arrayFrom(t, src, node) {
    const el = this.leaf(t);
    const ctor = arrayOf(nk(el));
    if (ctor && t.of.k === 'arr') {
      // rows share one block of memory, like on the board
      const dims = [];
      for (let x = t; x.k === 'arr'; x = x.of) dims.push(x.n);
      const flat = [];
      const put = (x, from) => {
        const size = layout(x)[0] / layout(el)[0];
        const start = flat.length;
        for (let k = 0; k < x.n && from.i < from.items.length; k++) {
          const it = from.items[from.i];
          if (x.of.k !== 'arr') {
            flat.push(this.take(x.of, from, node));
            continue;
          }
          if (it.k === 'initlist') {
            from.i++;
            const inner = { items: it.items, i: 0 };
            if (it.items.length === 1 && it.items[0].k === 'str') text(x.of, it.items[0]);
            else put(x.of, inner);
            if (inner.i < inner.items.length && it.items[0].k !== 'str') throw this.err(`too many initializers for '${typeName(x.of)}'`, inner.items[inner.i]);
          } else if (it.k === 'str' && isByte(el)) {
            from.i++;
            text(x.of, it);
          } else put(x.of, from);
        }
        while (flat.length < start + size) flat.push('0');
      };
      const text = (x, it) => {
        if (it.v.length > x.n) throw this.err(`"${it.v}" needs ${it.v.length + 1} chars, but there is room for ${x.n}`, it);
        for (let k = 0; k < x.n; k++) flat.push(k < it.v.length ? lit(it.v.charCodeAt(k), el).c : '0');
      };
      put(t, src);
      return `$.grid(new ${ctor}([${flat.join(',')}]), [${dims.join(', ')}])`;
    }
    const vals = [];
    while (vals.length < t.n && src.i < src.items.length) vals.push(this.take(t.of, src, node));
    if (ctor) return vals.length === t.n ? `new ${ctor}([${vals.join(',')}])` : `$.nums(${ctor}, ${t.n}, [${vals.join(',')}])`;
    if (t.of.k !== 'arr' && isWhole(t.of) && isObj(t.of) && vals.length < t.n && this.objNeedsArgs(t.of)) throw this.err(`every ${typeName(t.of)} in the array needs its values`, node);
    while (vals.length < t.n) vals.push(isCls(t.of) ? this.construct(plain(t.of), [], [], node) : this.zero(t.of, node));
    const c = `[${vals.join(', ')}]`;
    return isWhole(t.of) ? `$.linked(${c})` : c;
  }
  manyObjects(t, dims, node) {
    const size = Array.isArray(dims) ? `[${dims.join(', ')}]` : dims;
    if (isObj(t)) return `$.objects(${size}, () => ${this.objZero(t, node, true)})`;
    const I = this.info(t.d, node);
    if (I.pures.size) this.construct(t, [], [], node);
    if (!this.hasCtor(I)) return `$.objects(${size}, () => new ${I.js}())`;
    const G = this.noArgCtor(I, node);
    this.reach(G, node);
    this.dyn = true;
    const args = this.passArgs(G, [], [], node);
    return `(yield* $.built(${size}, () => new ${I.js}(), ${args.length ? `($o) => ${G.js}($o, ${args.join(', ')})` : G.js}))`;
  }

  // ---------- variables

  /** Works out a new variable: its symbol, first value, and whether the value needs the sketch to run (dyn). */
  variable(d, spec, js) {
    const outer = this.dyn;
    this.dyn = false;
    try {
      const sym = { js, node: d };
      let t = d.t;
      let value;
      const autoType = (x) => x.k === 'auto' || ((x.k === 'ptr' || x.k === 'ref') && autoType(x.to));
      if (t.k === 'arr' && t.n !== null && typeof t.n === 'object' && this.scopes.length && this.constValue(t.n) === undefined) {
        // the size is only known when the program gets here
        const n = this.expr(t.n);
        if (!isInt(n.t)) throw this.err('the size of an array must be a whole number', t.n);
        t = { ...arr(this.ty(t.of), null), vla: this.num(n, 'i32'), dep: false };
      } else if (autoType(t)) {
        if (!d.init && !d.args) throw this.err(`'${d.name}' needs a first value, because auto takes its type from it`, d);
        const e = d.init ?? d.args[0];
        if (e.k === 'initlist') throw this.err(`auto can't take its type from a { } list`, e);
        const r = this.expr(e);
        if (r.t.k === 'void') throw this.err('void value not ignored as it ought to be (this function gives nothing back)', e);
        if (r.t.k === 'null' || r.t.k === 'overload') throw this.err(`auto can't find a type in this value`, e);
        t = this.fillAuto(t, r.t, e);
        if (t.k !== 'ref') value = isCls(t) ? this.convert(r, plain(t), e) : isWhole(t) ? r.c : this.convert(r, plain(t), e);
      } else t = this.ty(t);
      if (t.k === 'arr' && t.n === null && !t.vla) {
        if (d.init?.k === 'initlist' && !(d.init.items.length === 1 && d.init.items[0].k === 'str' && isByte(t.of))) t = this.countItems(t, d.init);
        else if (d.init?.k === 'str' || d.init?.k === 'initlist') t = { ...t, n: (d.init.v ?? d.init.items[0].v).length + 1 };
        else throw this.err(`array size missing in '${d.name}'`, d);
      }
      for (let x = t.of; t.k === 'arr' && x?.k === 'arr'; x = x.of) if (x.n === null) throw this.err(`array bound missing in '${d.name}' (only the first size can be left out)`, d);
      if (t.k === 'void') throw this.err(`variable '${d.name}' declared void`, d);
      if (t.k === 'ref') {
        const e = d.init ?? d.args?.[0];
        if (!e) throw this.err(`'${d.name}' is a reference, so it needs to know what it refers to: = something`, d);
        const to = t.to;
        if (isWhole(to) || to.k === 'arr') {
          const r = this.expr(e);
          if (!same(r.t, to) && !this.isBase(to, r.t)) {
            if (!to.c) throw this.err(`cannot bind '${typeName(t)}' to a '${typeName(plain(r.t))}'`, e);
            value = this.convert(r, plain(to), e);
          } else {
            if (r.t.c && !to.c) throw this.err(`cannot bind '${typeName(t)}' to something const`, e);
            value = r.c;
          }
        } else if (to.c && !this.isPlace(e)) value = this.convert(this.expr(e), plain(to), e);
        else {
          const p = this.place(e);
          if (!same(p.t, to) || !p.ptr || (p.r && !p.r.lv)) {
            if (!to.c) throw this.err(`cannot bind '${typeName(t)}' to ${same(p.t, to) ? 'a value that is not a variable' : `a '${typeName(plain(p.t))}'`}`, e);
            value = this.convert(this.expr(e), plain(to), e);
          } else {
            if (p.t.c && !to.c) throw this.err(`cannot bind '${typeName(t)}' to something const`, e);
            value = p.pre ? `(${p.pre}${p.ptr()})` : p.ptr();
            sym.ref = true;
          }
        }
        sym.t = to;
        return { sym, value, dyn: true };
      }
      sym.t = t;
      if (value === undefined) value = this.initial(plain(t), d, d);
      if (t.c && isNum(t) && (d.init || d.args?.length)) {
        const v = /^\(?-?[\d.]+(e[+-]?\d+)?\)?$|^true$|^false$/.test(value) ? (value === 'true' ? 1 : value === 'false' ? 0 : Number(value.replace(/[()]/g, ''))) : undefined;
        if (v !== undefined) sym.cv = v;
      }
      if ((this.boxed.has(d) || spec.rtc) && !isWhole(t) && t.k !== 'arr') {
        sym.box = true;
        value = this.box(value, t);
      }
      const dyn = this.dyn || value.includes('yield') || value.includes('$t');
      if (spec.rtc) {
        if (dyn) throw this.err(`the first value of '${d.name}' must be a constant, because it lives in RTC memory`, d);
        value = `$.keep('${js}', () => ${value})`;
      }
      return { sym, value, dyn };
    } finally {
      this.dyn = outer || this.dyn;
    }
  }
  /** int a[] = { … }: how many elements there are. */
  countItems(t, init) {
    const perItem = t.of.k === 'arr' && init.items.length && init.items[0].k !== 'initlist' && !(init.items[0].k === 'str' && isByte(t.of.of)) ? layout(t.of)[0] / layout(this.leaf(t))[0] : 1;
    return { ...t, n: Math.ceil(init.items.length / perItem) };
  }
  fillAuto(t, from, node) {
    if (t.k === 'auto') return t.c ? constOf(from.k === 'arr' ? ptr(from.of) : from) : plain(from.k === 'arr' ? ptr(from.of) : from);
    if (t.k === 'ref') return ref(t.to.c ? constOf(from) : from, t.rv);
    const x = from.k === 'arr' ? ptr(from.of) : from;
    if (!isPtr(x)) throw this.err(`auto* needs a pointer, but this is a '${typeName(from)}'`, node);
    return t.to.k === 'auto' ? (t.to.c ? ptr(constOf(x.to)) : x) : ptr(this.fillAuto(t.to, x.to, node));
  }

  globalDecl(it, init) {
    this.ctx = this.globalCtx;
    this.ctx.temps = 0;
    for (const d of it.list) {
      this.attempt(() => {
        if (d.q) {
          const sym = this.info(d.q, d).statics.get(d.name);
          if (!sym) throw this.err(`'${d.q.name}' has no static member named '${d.name}'`, d);
          if (!sym.missing && sym.cv === undefined) throw this.err(`redefinition of '${d.q.name}::${d.name}'`, d);
          if (sym.cv === undefined) this.aside(() => this.defineStatic(sym, d), { ctx: Object.assign(this.globalCtx, { cls: d.q }) });
          this.globalCtx.cls = null;
          return;
        }
        if (it.spec.isExtern && !d.init && !d.args) {
          const t = this.ty(d.t);
          if (!this.globals.has(d.name)) this.declare(d.name, { js: `v_${d.name}`, t, extern: true, node: d }, d);
          return;
        }
        const v = this.variable(d, it.spec, `v_${d.name}`);
        const old = this.globals.get(d.name);
        if (old?.extern) {
          const order = old.order;
          Object.assign(old, v.sym, { extern: false, order });
        } else this.declare(d.name, v.sym, d);
        const sym = old?.extern === false ? old : v.sym;
        sym.progmem = it.spec.progmem || it.spec.rtc;
        sym.name = d.name;
        sym.global = true;
        if (sym.cv !== undefined && !sym.box) return; // a constant takes no memory
        this.globalList.push(`let v_${d.name} = ${v.dyn ? (sym.ref || sym.box || isWhole(this.leaf(sym.t)) ? 'null' : this.zero(plain(sym.t), d)) : v.value};`);
        if (v.dyn) init.push(`${this.line(d)}v_${d.name} = ${v.value};`);
      });
    }
  }
  line(node) {
    const at = node.at ?? node;
    if (this.files[at.f]?.[0] === '<') return ''; // inside a library: errors belong to the line that called it
    return `$.ln=${at.f * 100000 + at.line};`;
  }

  /** Declarations inside a function → code. inFor: they stand in for (…;;) */
  localDecl(it, inFor = false) {
    const parts = [];
    let out = '';
    const flush = () => {
      if (parts.length) out += `let ${parts.join(', ')};`;
      parts.length = 0;
    };
    for (const d of it.list) {
      if (it.spec.isStatic) {
        if (inFor) throw this.err('static is not allowed here', it);
        flush();
        out += this.staticLocal(d, it.spec);
        continue;
      }
      if (it.spec.isExtern && !d.init) {
        const g = this.globals.get(d.name);
        if (!g) throw this.err(`'${d.name}' was not declared in this scope`, d);
        this.declare(d.name, g, d);
        continue;
      }
      const { sym, value } = this.variable(d, it.spec, this.localName(d.name));
      sym.ctx = this.ctx;
      this.declare(d.name, sym, d);
      if (sym.cv !== undefined && !sym.box) continue;
      parts.push(`${sym.js} = ${value}`);
      if (isCls(sym.t) && !sym.ref && d.t.k !== 'ref' && this.destroyer(sym.t.d)) {
        flush();
        const scope = this.scopes[this.scopes.length - 1];
        (scope.dtors ??= []).push(`yield* $.del(${sym.js}, false);`);
      }
    }
    if (inFor) return parts.length ? `let ${parts.join(', ')}` : '';
    flush();
    return out;
  }
  staticLocal(d, spec) {
    const js = `s${++this.count}_${d.name}`;
    const v = this.variable(d, spec, js);
    v.sym.isStatic = true;
    v.sym.global = true;
    v.sym.name = d.name;
    v.sym.progmem = spec.progmem;
    this.declare(d.name, v.sym, d);
    if (v.sym.cv !== undefined && !v.sym.box) return '';
    if (!v.dyn) {
      this.statics.push(`let ${js} = ${v.value};`);
      return '';
    }
    this.statics.push(`let ${js}, ${js}$ = false;`);
    return `if (!${js}$) {${js}$ = true;${js} = ${v.value};}`;
  }

  // ---------- statements

  statements(list) {
    const out = [];
    let close = '';
    const scope = this.scopes[this.scopes.length - 1];
    for (const s of list) {
      if (this.errors.length >= MAX_ERRORS) break;
      this.attempt(() => out.push(this.stmt(s)));
      while (scope.dtors?.length) {
        out.push('try {');
        close = `} finally {${scope.dtors.shift()}}${close}`;
      }
    }
    return out.join('\n') + close;
  }
  /** A statement with names of its own: the body of an if or a loop. */
  sub(s) {
    this.scopes.push(new Map());
    const c = this.statements(s.k === 'block' ? s.body : [s]);
    this.scopes.pop();
    return `{\n${c}\n}`;
  }
  mark(s) {
    return `${this.line(s)}$.now+=${STMT_CYCLES};`;
  }
  stmt(s) {
    this.ctx.temps = 0;
    switch (s.k) {
      case 'block': return this.sub(s);
      case 'empty': return '';
      case 'seq': return s.list.map((x) => this.stmt(x)).join('\n');
      case 'enum':
        this.enumDecl(s.d);
        return '';
      case 'decl': {
        const c = this.localDecl(s);
        return c ? this.mark(s) + c : '';
      }
      case 'expr': return `${this.mark(s)}${this.expr(s.e, true).c};`;
      case 'if': return this.withDecl(s, () => {
        const c = this.cond(s.cond);
        return `${this.mark(s)}if (${c}) ${this.sub(s.then)}${s.els ? ` else ${this.sub(s.els)}` : ''}`;
      });
      case 'while':
        if (s.decl) return this.withDecl(s, () => '', (d) => `for (;;) {if(($.now+=4)>=$.lim)yield 0;${d}${this.mark(s)}if (!${this.cond(s.cond)}) break;${this.sub(s.body)}}`);
        return `${this.mark(s)}while (${this.cond(s.cond)}) {if(($.now+=4)>=$.lim)yield 0;${this.sub(s.body)}}`;
      case 'do': {
        const body = this.sub(s.body);
        return `${this.mark(s)}do {if(($.now+=4)>=$.lim)yield 0;${body}} while (${this.cond(s.cond)});`;
      }
      case 'for': {
        this.scopes.push(new Map());
        const init = !s.init ? '' : s.init.k === 'decl' ? this.localDecl(s.init, true) : this.expr(s.init.e, true).c;
        const cond = s.cond ? this.cond(s.cond) : '';
        const step = s.step ? this.expr(s.step, true).c : '';
        const body = this.sub(s.body);
        this.scopes.pop();
        return `${this.mark(s)}for (${init}; ${cond}; ${step}) {if(($.now+=4)>=$.lim)yield 0;${body}}`;
      }
      case 'forin': return this.forIn(s);
      case 'switch': return this.withDecl(s, () => this.switchStmt(s));
      case 'break': case 'continue': return `${s.k};`;
      case 'return': return this.mark(s) + this.returnStmt(s);
    }
    throw this.err(`unexpected ${s.k}`, s);
  }
  /** if (int x = f()) … : the variable lives around the statement. */
  withDecl(s, make, loop) {
    if (!s.decl) return make();
    this.scopes.push(new Map());
    const d = this.localDecl(s.decl);
    const c = loop ? loop(d) : d + make();
    this.scopes.pop();
    return `{${c}}`;
  }
  returnStmt(s) {
    const { ctx } = this;
    if (ctx.F?.kind === 'ctor') {
      if (s.e) throw this.err(`a constructor can't return a value`, s);
      return 'return $this;';
    }
    if (!s.e) {
      if (ctx.ret === null) ctx.ret = VOID;
      if (ctx.ret.k !== 'void') throw this.err(`return-statement with no value, in function returning '${typeName(ctx.ret)}'`, s);
      return 'return;';
    }
    if (s.e.k === 'initlist') {
      if (!ctx.ret || ctx.ret.k === 'void') throw this.err('this function has no type for a { } list', s);
      return `return ${this.initial(plain(ctx.ret.k === 'ref' ? ctx.ret.to : ctx.ret), { init: s.e }, s.e)};`;
    }
    const r = this.expr(s.e);
    ctx.ret ??= r.t.k === 'arr' ? ptr(r.t.of) : plain(r.t);
    const { ret } = ctx;
    if (ret.k === 'void') {
      if (r.t.k !== 'void') throw this.err(`return-statement with a value, in function returning 'void'`, s);
      return `${r.c};return;`;
    }
    if (ret.k === 'ref') return `return ${this.passArg(s.e, r, ret)};`;
    // an object of this function is given away, not copied
    const local = s.e.k === 'id' && isCls(r.t) && same(r.t, ret) && this.scopes.some((x) => x.get(s.e.name)?.ctx === ctx && x.get(s.e.name).node.t?.k !== 'ref');
    return `return ${local ? r.c : this.convert(r, plain(ret), s.e)};`;
  }
  forIn(s) {
    this.scopes.push(new Map());
    const n = ++this.count;
    const list = s.e.k === 'initlist' ? null : this.expr(s.e);
    let el;
    let from;
    let size;
    if (!list) {
      if (!s.e.items.length) throw this.err('this list is empty', s.e);
      const r = this.expr(s.e.items[0]);
      el = s.t.k === 'auto' || (s.t.k === 'ref' && s.t.to.k === 'auto') ? plain(r.t.k === 'arr' ? ptr(r.t.of) : r.t) : plain(this.ty(s.t.k === 'ref' ? s.t.to : s.t));
      from = this.arrayValue(arr(el, s.e.items.length), s.e, s.e);
      size = s.e.items.length;
    } else if (list.t.k === 'arr') {
      el = list.t.c ? constOf(list.t.of) : list.t.of;
      from = list.c;
      size = `$a${n}.length`;
    } else if (list.t.k === 'String') {
      el = T('char');
      from = list.c;
      size = `$a${n}.length`;
    } else if (isCls(list.t) && this.methods(list.t.d, 'begin') && this.methods(list.t.d, 'end')) return this.forIterator(s, n);
    else throw this.err(`a range-based for needs an array or a String, not a '${typeName(list.t)}'${isPtr(list.t) ? ' (inside a function, an array parameter is only a pointer)' : ''}`, s.e);
    const isAuto = (x) => x.k === 'auto' || (x.k === 'ref' && x.to.k === 'auto');
    const t = isAuto(s.t) ? this.fillAuto(s.t, el, s) : this.ty(s.t);
    const text = list?.t.k === 'String';
    const at = text ? `$.charAt($a${n}, $k${n})` : `$a${n}[$k${n}]`;
    const sym = { js: this.localName(s.name), node: s, ctx: this.ctx, t: t.k === 'ref' ? t.to : t };
    let value;
    if (t.k === 'ref' && !isWhole(t.to) && !t.to.c && t.to.k !== 'arr') {
      if (text) throw this.err('the characters of a String can only be read this way', s);
      if (!same(el, t.to) || el.c) throw this.err(`cannot bind '${typeName(t)}' to a '${typeName(el)}'`, s);
      sym.ref = true;
      value = `$.p($a${n}, $k${n})`;
    } else {
      const r = { c: at, t: el, lv: true };
      value = t.k === 'ref' && same(t.to, el) ? at : this.convert(r, plain(sym.t), s);
      if (this.boxed.has(s) && !isWhole(sym.t) && sym.t.k !== 'arr') {
        sym.box = true;
        value = this.box(value, sym.t);
      }
    }
    this.declare(s.name, sym, s.nameAt);
    const body = this.sub(s.body);
    this.scopes.pop();
    return `${this.mark(s)}for (let $a${n} = ${from}, $k${n} = 0, $n${n} = ${size}; $k${n} < $n${n}; $k${n}++) {if(($.now+=4)>=$.lim)yield 0;let ${sym.js} = ${value};${body}}`;
  }
  /** for (x : object with begin() and end()) */
  forIterator(s, n) {
    const { at } = s;
    const id = (name) => ({ k: 'id', name, q: null, at });
    const call = (f) => ({ k: 'call', f: { k: 'member', obj: s.e, name: f, arrow: false, q: null, at }, args: [], at });
    const it = `$it${n}`;
    const loop = (s.loop ??= {
      k: 'for', at,
      init: { k: 'decl', spec: {}, list: [{ name: it, t: T('auto'), init: call('begin'), at }], at },
      cond: { k: 'bin', op: '!=', a: id(it), b: call('end'), at },
      step: { k: 'pre', op: '++', a: id(it), at },
      body: { k: 'block', body: [{ k: 'decl', spec: {}, list: [{ name: s.name, t: s.t, init: { k: 'deref', a: id(it), at }, at: s.nameAt }], at }, s.body], at },
    });
    const c = this.stmt(loop);
    this.scopes.pop();
    return c;
  }
  switchStmt(s) {
    let e = this.expr(s.e);
    if (isCls(e.t)) e = this.userConvert(e, intT(), s.e) ?? e;
    if (!isInt(e.t)) throw this.err(`switch quantity is not an integer (it's ${typeName(e.t)})${e.t.k === 'String' ? ' — use if / else if for text' : ''}`, s.e);
    const seen = new Set();
    this.scopes.push(new Map());
    const value = (x) => {
      const r = this.expr(x);
      if (r.cv === undefined || !isNum(r.t)) throw this.err('case label does not reduce to an integer constant', x);
      if (e.t.k === 'enum' && e.t.d.scoped && !same(r.t, e.t)) throw this.err(`this case needs a '${typeName(e.t)}': ${typeName(e.t)}::…`, x);
      return Math.trunc(r.cv);
    };
    // variables of the whole switch are made in front of it: any case may use them
    const hoisted = [];
    const cases = s.cases.map((c) => {
      let label = 'default:';
      if (c.v) {
        const from = value(c.v);
        const to = c.to ? value(c.to) : from;
        if (to - from > 2000) throw this.err('this range of cases is too long', c);
        const labels = [];
        for (let v = from; v <= to; v++) {
          if (seen.has(v)) throw this.err(`duplicate case value ${v}`, c);
          seen.add(v);
          labels.push(`case ${v}:`);
        }
        label = labels.join('');
      } else if (seen.has('default')) throw this.err('multiple default labels in one switch', c);
      else seen.add('default');
      const body = c.body.map((b) => {
        let code = '';
        this.attempt(() => {
          code = this.stmt(b);
          if (b.k !== 'decl') return;
          if (target.wide && c !== s.cases[s.cases.length - 1] && b.list.some((x) => x.init || x.args)) {
            throw this.err(`put { } around this case: '${b.list[0].name}' would also exist in the next one, without its value`, b);
          }
          code = code.replace(/let (v_[^;]*;)/, (all, rest) => {
            hoisted.push(...b.list.map((x) => this.scopes[this.scopes.length - 1].get(x.name)?.js).filter((x) => x && rest.includes(`${x} = `)));
            return rest;
          });
        });
        return code;
      });
      return `${label}\n${body.join('\n')}`;
    });
    this.scopes.pop();
    const before = hoisted.length ? `let ${[...new Set(hoisted)].join(', ')};` : '';
    return `{${this.mark(s)}${before}switch (+(${e.c})) {\n${cases.join('\n')}\n}}`;
  }

  lambda(e) {
    const outer = this.ctx;
    const ctx = this.newCtx({ lambda: e, outer, cls: outer.cls, F: null, self: outer.self, ret: e.ret ? this.norm(this.ty(e.ret)) : null, caps: new Map(), copies: [] });
    const extra = new Map();
    for (const c of e.caps.list) {
      if (c.init) {
        const r = this.expr(c.init);
        const t = plain(r.t.k === 'arr' ? ptr(r.t.of) : r.t);
        const sym = { js: `v_${c.name}`, node: c, ctx, t };
        let v = this.convert(r, t, c.init);
        if (this.boxed.has(c) && !isWhole(t)) {
          sym.box = true;
          v = this.box(v, t);
        }
        extra.set(c.name, sym);
        ctx.copies.push([sym.js, v]);
        continue;
      }
      const s = this.find({ k: 'id', name: c.name, q: null, at: c.at });
      if (!s) throw this.err(`'${c.name}' was not declared in this scope`, c);
      if (s.field) throw this.err(`'${c.name}' belongs to the object — write [this] instead`, c);
      if (!s.ctx) throw this.err(`'${c.name}' is a global variable, which a lambda can use without capturing it — leave it out of [ ]`, c);
      const from = this.use(s, { name: c.name, at: c.at });
      if (c.byRef) ctx.caps.set(s, from);
      else this.captureCopy(ctx, s, from, c);
    }
    if (outer.self && !e.caps.self && !e.caps.all) ctx.self = null;
    let code;
    const params = [];
    const types = [];
    this.aside(() => {
      this.ctx = ctx;
      this.scopes = [...this.scopes, extra, new Map()];
      let head = '';
      e.params.forEach((p, i) => {
        const t = this.norm(this.ty(p.t));
        if (t.k === 'auto') throw this.err('auto parameters of a lambda are not supported in the simulator — write the type', p);
        const js = p.name ? this.localName(p.name) : `$p${i}`;
        params.push(js);
        types.push(t);
        if (p.name) head += this.declareParam(p.name, js, t, p, ctx);
      });
      const body = this.statements(e.body.body);
      const ret = ctx.ret ?? VOID;
      const end = ret.k === 'void' || ret.k === 'ref' ? '' : `return ${this.zero(ret, e)};`;
      code = `(function*(${params.join(', ')}){if(($.now+=12)>=$.lim)yield 0;${this.tempDecl(ctx)}${head}\n${body}\n${end}})`;
    });
    if (ctx.copies.length) code = `((${ctx.copies.map((c) => c[0]).join(', ')}) => ${code})(${ctx.copies.map((c) => c[1]).join(', ')})`;
    return { c: code, t: fnT(ctx.ret ?? VOID, types) };
  }

  // ---------- JavaScript classes for the sketch's structs and classes

  classCode(I) {
    if (this.isRaw(I.d)) return this.rawClassCode(I);
    const fields = [...I.fields.values()];
    const sup = I.base ? 'super();' : '';
    const first = fields.map((f) => `this.${f.js}=${f.value ?? (f.ref ? 'null' : isObj(f.t) && this.objNeedsArgs(f.t) ? 'null' : this.blank(f.t, f.node))};`).join('');
    const copy = fields.map((f) => this.copyField(f)).join('');
    return `class ${I.js}${I.base ? ` extends ${this.jsClass(I.base)}` : ''}{
constructor(){${sup}${first}}
$set(o){${I.base ? 'super.$set(o);' : ''}${copy}return this;}
${this.fillCode(fields)}}${this.slotCode(I)}`;
  }
  copyField(f) {
    const [a, b] = [`this.${f.js}`, `o.${f.js}`];
    if (f.ref) return `${a}=${b};`;
    if (f.t.k === 'arr') return arrayOf(nk(f.t.of)) ? `${a}.set(${b});` : `$.copyInto(${a}, ${b});`;
    return isCls(f.t) ? `${a}.$set(${b});` : `${a}=${b};`;
  }
  fillCode(fields) {
    const names = fields.map((f, i) => `a${i}`);
    return `$fill(${names.join(',')}){${fields.map((f, i) => `if(a${i}!==undefined)this.${f.js}=a${i};`).join('')}return this;}\n`;
  }
  slotCode(I) {
    const out = [];
    for (const list of I.methods.values()) for (const F of list) if (F.slot && F.node.body && !F.node.tparams) out.push(`${I.js}.prototype.${F.slot}=${F.js};`);
    if (I.dtorAll) {
      if (I.dtor?.node.body) out.push(`${I.js}.prototype.$dtor=${I.dtor.js};`);
      else out.push(`${I.js}.prototype.$dtor=function*($this){${this.aside(() => this.dtorRest(I.d))}};`);
    }
    if (I.baseObj) out.push(`$.printer(${I.js});`);
    return out.length ? '\n' + out.join('\n') : '';
  }
  /** Raw classes keep their numbers in real bytes, because the sketch looks at them that way. n: a new object, not a look at existing bytes. */
  isRaw(d) {
    if (this.rawClasses.has(d)) return true;
    for (const I of this.classes.values()) {
      if (I.d === d || I.d.tparams || !this.rawClasses.has(I.d)) continue;
      const holds = (x) => {
        const X = this.classes.get(x);
        if (!X) return false;
        return X.base === d || (X.base && holds(X.base)) || [...X.fields.values()].some((f) => { const l = this.leaf(f.t); return isCls(l) && !f.ref && (l.d === d || holds(l.d)); });
      };
      if (holds(I.d)) return true;
    }
    return false;
  }
  rawClassCode(I) {
    const { d } = I;
    const [size] = layout(cls(d));
    const fields = [...I.fields.values()];
    const make = [];
    const access = [];
    const copy = [];
    const first = [];
    for (const f of fields) {
      const p = `this.${f.js}`;
      const k = nk(f.t);
      if (f.ref || !(k || isCls(f.t) || (f.t.k === 'arr' && (nk(this.leaf(f.t)) || isCls(this.leaf(f.t)))))) {
        // text, pointers and library objects stay outside the bytes
        make.push(`${p}=${f.value ?? (f.ref || (isObj(f.t) && this.objNeedsArgs(f.t)) ? 'null' : this.zero(f.t, f.node))};`);
        copy.push(this.copyField(f));
        continue;
      }
      if (k && f.bits !== undefined) {
        access.push(`get ${f.js}(){return $.getBits(this.$v,${f.at},${f.bit},${f.bits},${k === 'i8' || k === 'i16' || k === 'i32'});}set ${f.js}(v){$.setBits(this.$v,${f.at},${f.bit},${f.bits},v);}`);
      } else if (k) {
        access.push(`get ${f.js}(){return $.get(this.$v,${f.at},'${k === 'char' ? (target.wide ? 'u8' : 'i8') : k}');}set ${f.js}(v){$.put(this.$v,${f.at},'${k === 'char' ? 'u8' : k}',v);}`);
      } else {
        const own = `$${f.js}`;
        if (isCls(f.t)) make.push(`this.${own}=new ${this.jsClass(f.t.d)}(this.$v,${f.at},n);`);
        else {
          const el = this.leaf(f.t);
          const dims = [];
          for (let x = f.t; x.k === 'arr'; x = x.of) dims.push(x.n);
          const mk = isCls(el) ? `(o)=>new ${this.jsClass(el.d)}(this.$v,o,n)` : arrayOf(nk(el));
          make.push(`this.${own}=$.inside(this.$v,${f.at},[${dims.join(',')}],${layout(el)[0]},${mk});`);
        }
        access.push(`get ${f.js}(){return this.${own};}set ${f.js}(v){${isCls(f.t) ? `this.${own}.$set(v);` : `$.copyInto(this.${own},v);`}}`);
      }
      if (f.value !== undefined) first.push(`${p}=${f.value};`);
    }
    const start = I.base ? 'super(v,at,n);' : `this.$v=$.bytes(v,at,${size});`;
    const places = fields.filter((f) => f.at !== undefined).map((f) => `${f.js}:${f.at}`).join(',');
    return `class ${I.js}${I.base ? ` extends ${this.jsClass(I.base)}` : ''}{
constructor(v,at=0,n=!v){${I.base ? `v=v??$.bytes(null,0,${size});` : ''}${start}${make.join('')}${first.length ? `if(n){${first.join('')}}` : ''}}
${access.join('\n')}
$set(o){$.copyBytes(this.$v,o.$v,${size});${I.base ? 'super.$set(o);' : ''}${copy.join('')}return this;}
${this.fillCode(fields)}}
${I.js}.$size=${size};${I.js}.$at={${I.base ? `...${this.jsClass(I.base)}.$at,` : ''}${places}};${this.slotCode(I)}`;
  }
}

const seen = () => ({ syms: new Set(), texts: new Set(), funcs: new Set() });

/** Letters that differ between two words (swapped neighbours count once); stops at `max`. */
function distance(a, b, max) {
  let before = null;
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      least = Math.min(least, v);
    }
    if (least >= max) return max;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}
export { BOOL, isPure };
