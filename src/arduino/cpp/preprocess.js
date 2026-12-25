// The preprocessor: #include, #define (with and without arguments), #if … #endif.
// Turns the sketch and its extra tabs into one list of tokens.
import { CompileError, errAt } from './errors.js';
import { splitLines, lexLine } from './lexer.js';

/**
 * More than a real sketch needs. Without these limits, a few lines of macros or #includes that
 * double each time would fill the computer's memory, and a saved project would do so again and again.
 */
const MOST_MADE = 150_000; // tokens that come out of macros
const MOST_WORD = 100_000; // characters of a text or name that a macro puts together
const MOST_TEXT = 5_000_000; // characters of all files, each time they are included
const MOST_TOKENS = 400_000;

const isOp = (t, v) => !!t && t.t === 'op' && t.v === v;
const rawText = (t) => t.raw ?? String(t.v);

/** A macro's replacement, read when it is first used (so an odd unused macro does no harm). */
function bodyOf(m) {
  if (!m.body) m.body = lexLine(m.text, m.line, m.f, m.raws);
  return m.body;
}

/** Puts a macro's arguments into its replacement text (# makes text, ## joins two names). */
function substitute(m, args, tok, macros) {
  const out = [];
  const body = bodyOf(m);
  const at = { line: tok.line, col: tok.col, f: tok.f };
  const which = (t) => (t && t.t === 'id' && m.params ? m.params.indexOf(t.v) : -1);
  const expanded = [];
  for (let i = 0; i < body.length; i++) {
    const t = body[i];
    if (isOp(t, '#') && m.params && which(body[i + 1]) >= 0) {
      const a = args[which(body[++i])];
      const text = a.map((x, k) => (k && x.sp ? ' ' : '') + rawText(x)).join('');
      if (text.length > MOST_WORD) throw tooLong(tok);
      out.push({ t: 'str', v: text, raw: JSON.stringify(text), sp: t.sp, ...at });
      continue;
    }
    if (isOp(t, '##') && out.length && i + 1 < body.length) {
      const k = which(body[++i]);
      const right = k >= 0 ? args[k] : [body[i]];
      const left = out.pop();
      if (isOp(left, ',') && m.variadic && k === m.params.length - 1) {
        // the usual ", ##__VA_ARGS__": the comma goes when there is nothing after it
        if (right.length) out.push(left, ...right);
        continue;
      }
      if (left.t === 'gap') {
        out.push(...right.map((x) => ({ ...x, ...at })));
        continue;
      }
      if (!right.length) {
        out.push(left);
        continue;
      }
      if (rawText(left).length + rawText(right[0]).length > MOST_WORD) throw tooLong(tok);
      let joined;
      try {
        joined = lexLine(rawText(left) + rawText(right[0]), tok.line, tok.f);
      } catch {
        joined = [left, right[0]];
      }
      out.push(...joined.map((x) => ({ ...x, ...at, sp: left.sp })), ...right.slice(1));
      continue;
    }
    const k = which(t);
    if (k >= 0) {
      if (isOp(body[i + 1], '##')) {
        if (args[k].length) out.push(...args[k]);
        else out.push({ t: 'gap', v: '', raw: '', ...at });
      } else {
        if (!expanded[k]) expand(args[k], macros, (expanded[k] = []));
        out.push(...expanded[k]);
      }
      continue;
    }
    out.push({ ...t, ...at });
  }
  return out.filter((t) => t.t !== 'gap');
}

const tooLong = (tok) => errAt(`the macro ${tok.v} makes this sketch too long for the simulator`, tok);

/** Replaces macros in toks and adds the result to out. */
export function expand(toks, macros, out) {
  if (!toks.some((t) => t.t === 'id' && macros.has(t.v))) {
    for (const t of toks) out.push(t);
    return;
  }
  const stack = toks.slice().reverse();
  while (stack.length) {
    const tok = stack.pop();
    const m = tok.t === 'id' && !tok.hide?.has(tok.v) ? macros.get(tok.v) : undefined;
    if (!m) {
      out.push(tok);
      continue;
    }
    if (m.make) {
      out.push({ ...m.make(tok), line: tok.line, col: tok.col, f: tok.f });
      continue;
    }
    let args = null;
    if (m.params) {
      if (!isOp(stack[stack.length - 1], '(')) {
        out.push(tok);
        continue;
      }
      stack.pop();
      args = [[]];
      for (let depth = 0; ; ) {
        const a = stack.pop();
        if (!a) throw errAt(`the ( after macro ${tok.v} is never closed`, tok);
        if (isOp(a, ')') && depth-- === 0) break;
        if (isOp(a, '(')) depth++;
        if (isOp(a, ',') && depth === 0 && !(m.variadic && args.length >= m.params.length)) args.push([]);
        else args[args.length - 1].push(a);
      }
      if (m.params.length === 0 && args.length === 1 && !args[0].length) args = [];
      if (m.variadic && args.length === m.params.length - 1) args.push([]);
      if (args.length !== m.params.length) throw errAt(`macro ${tok.v} needs ${m.params.length} argument${m.params.length === 1 ? '' : 's'}, but ${args.length} given`, tok);
    }
    const hide = new Set(tok.hide);
    hide.add(tok.v);
    const repl = substitute(m, args, tok, macros);
    macros.made = (macros.made ?? 0) + repl.length + 1 + (hide.size >> 2);
    if (macros.made > MOST_MADE) throw tooLong(tok);
    for (let i = repl.length - 1; i >= 0; i--) {
      const r = repl[i];
      if (r.t !== 'id') stack.push(r);
      else stack.push({ ...r, hide: r.hide ? new Set([...r.hide, ...hide]) : hide });
    }
  }
}

/** The value of an #if condition. */
function evalCondition(toks, macros, env, at) {
  const flat = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === 'id' && (t.v === 'defined' || t.v === '__has_include')) {
      const paren = isOp(toks[i + 1], '(');
      let v = 0;
      if (t.v === 'defined') {
        const name = toks[i + (paren ? 2 : 1)];
        if (!name || name.t !== 'id') throw errAt('"defined" needs a name', at);
        v = +(macros.has(name.v) || env.isConstant(name.v));
        i += paren ? 3 : 1;
      } else {
        let name = '';
        let j = i + 2;
        for (; j < toks.length && !isOp(toks[j], ')'); j++) name += toks[j].t === 'str' ? toks[j].v : isOp(toks[j], '<') || isOp(toks[j], '>') ? '' : rawText(toks[j]);
        v = +env.hasHeader(name);
        i = j;
      }
      flat.push({ ...t, t: 'num', v });
    } else flat.push(t);
  }
  const list = [];
  expand(flat, macros, list);
  let p = 0;
  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const DO = {
    '||': (a, b) => +(!!a || !!b), '&&': (a, b) => +(!!a && !!b), '|': (a, b) => a | b, '^': (a, b) => a ^ b, '&': (a, b) => a & b,
    '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b),
    '<<': (a, b) => a * 2 ** b, '>>': (a, b) => Math.floor(a / 2 ** b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
    '/': (a, b) => (b ? Math.trunc(a / b) : 0), '%': (a, b) => (b ? a % b : 0),
  };
  const bad = () => errAt('this #if condition cannot be read', at);
  const unary = () => {
    const t = list[p++];
    if (!t) throw bad();
    if (t.t === 'num' || t.t === 'char') return t.v;
    if (t.t === 'id') {
      if (t.v === 'true') return 1;
      if (isOp(list[p], '(')) throw bad();
      return env.constant(t.v) ?? 0;
    }
    if (t.t === 'op') {
      if (t.v === '!') return +!unary();
      if (t.v === '-') return -unary();
      if (t.v === '+') return unary();
      if (t.v === '~') return ~unary();
      if (t.v === '(') {
        const v = cond();
        if (!isOp(list[p++], ')')) throw bad();
        return v;
      }
    }
    throw bad();
  };
  const binary = (level) => {
    if (level >= LEVELS.length) return unary();
    let a = binary(level + 1);
    while (list[p] && list[p].t === 'op' && LEVELS[level].includes(list[p].v)) a = DO[list[p++].v](a, binary(level + 1));
    return a;
  };
  const cond = () => {
    const c = binary(0);
    if (!isOp(list[p], '?')) return c;
    p++;
    const a = cond();
    if (!isOp(list[p++], ':')) throw bad();
    const b = cond();
    return c ? a : b;
  };
  if (!list.length) throw errAt('#if with no expression', at);
  const v = cond();
  if (p < list.length) throw bad();
  return !!v;
}

/**
 * @param source  the sketch
 * @param tabs    other tabs: { 'name.h': text }
 * @param env     { macros: Map, constant(name), isConstant(name), header(name, tok) → { src? } (throws if unknown), hasHeader(name) }
 * @returns { toks, files, from } files[f] is the tab's name (0 = the sketch). The text of a library
 *   is a file '<Name.h>', and from.get(f) is the #include that brought it in.
 */
export function preprocess(source, tabs, env) {
  const files = ['sketch.ino'];
  const from = new Map();
  const macros = new Map(env.macros);
  macros.set('__LINE__', { make: (t) => ({ t: 'num', v: t.line, suf: '', raw: String(t.line) }) });
  macros.set('__FILE__', { make: (t) => ({ t: 'str', v: files[t.f], raw: JSON.stringify(files[t.f]) }) });
  const now = new Date();
  const text = (v) => ({ make: () => ({ t: 'str', v, raw: JSON.stringify(v) }) });
  macros.set('__DATE__', text(`${now.toLocaleString('en-US', { month: 'short' })} ${String(now.getDate()).padStart(2)} ${now.getFullYear()}`));
  macros.set('__TIME__', text([now.getHours(), now.getMinutes(), now.getSeconds()].map((x) => String(x).padStart(2, '0')).join(':')));
  macros.set('__COUNTER__', { make: () => ({ t: 'num', v: counter, suf: '', raw: String(counter++) }) });
  let counter = 0;
  let read = 0;
  const once = new Set();
  const out = [];
  let pending = [];
  const flush = () => {
    if (pending.length) expand(pending, macros, out);
    pending = [];
  };

  const run = (text, f, depth) => {
    if (depth > 40) throw new CompileError('#include goes round in circles', 1, 1, f);
    read += text.length + 200;
    if (read > MOST_TEXT || out.length > MOST_TOKENS) throw new CompileError('this sketch is too long for the simulator', 1, 1, f);
    const { lines, raws } = splitLines(text, f);
    const conds = [];
    let active = true;
    const refresh = () => (active = conds.every((c) => c.active));
    for (const { text: lt, line } of lines) {
      const m = /^\s*#\s*(\w*)(.*)$/s.exec(lt);
      if (!m) {
        if (active && lt.trim()) for (const t of lexLine(lt, line, f, raws)) pending.push(t);
        continue;
      }
      const dir = m[1];
      const rest = m[2];
      const at = { line, col: 1 + lt.search(/\S/), f };
      const fail = (msg) => errAt(msg, at);
      if (dir === 'ifdef' || dir === 'ifndef') {
        const name = /^\s*([\w$]+)/.exec(rest)?.[1];
        if (active && !name) throw fail(`#${dir} needs a name`);
        const has = macros.has(name) || env.isConstant(name);
        const ok = active && (dir === 'ifdef' ? has : !has);
        conds.push({ active: ok, taken: ok || !active, line });
        refresh();
        continue;
      }
      if (dir === 'if') {
        const ok = active && evalCondition(lexLine(rest, line, f, raws), macros, env, at);
        conds.push({ active: ok, taken: ok || !active, line });
        refresh();
        continue;
      }
      if (dir === 'elif' || dir === 'else') {
        const top = conds[conds.length - 1];
        if (!top) throw fail(`#${dir} without #if`);
        top.active = !top.taken && (dir === 'else' || evalCondition(lexLine(rest, line, f, raws), macros, env, at));
        if (top.active) top.taken = true;
        refresh();
        continue;
      }
      if (dir === 'endif') {
        if (!conds.pop()) throw fail('#endif without #if');
        refresh();
        continue;
      }
      if (!active) continue;
      switch (dir) {
        case 'include': {
          let inc = /^\s*[<"]([^>"]+)[>"]/.exec(rest)?.[1]?.trim();
          if (!inc) {
            const list = [];
            expand(lexLine(rest, line, f, raws), macros, list);
            if (list[0]?.t === 'str') inc = list[0].v;
          }
          if (!inc) throw fail('#include expects <FILENAME> or "FILENAME"');
          flush();
          // <Fonts/FreeSans9pt7b.h> also finds a tab named FreeSans9pt7b.h
          const tab = [inc, inc.split('/').pop()].find((name) => Object.hasOwn(tabs, name)) ?? null;
          if (tab) {
            if (once.has(tab)) break;
            let k = files.indexOf(tab);
            if (k < 0) k = files.push(tab) - 1;
            run(tabs[tab], k, depth + 1);
            flush();
          } else {
            const h = env.header(inc, at);
            if (h?.src && !once.has('<' + inc)) {
              once.add('<' + inc);
              const k = files.push(`<${inc}>`) - 1;
              from.set(k, at);
              run(h.src, k, depth + 1);
              flush();
            }
          }
          break;
        }
        case 'define': {
          const d = /^\s+([A-Za-z_$][\w$]*)(\(([^)]*)\))?(.*)$/s.exec(rest);
          if (!d) throw fail('macro names must be identifiers');
          let params = null;
          let variadic = false;
          if (d[2]) {
            params = d[3].trim() ? d[3].split(',').map((x) => x.trim()) : [];
            const last = params[params.length - 1];
            if (last?.endsWith('...')) {
              variadic = true;
              params[params.length - 1] = last.slice(0, -3).trim() || '__VA_ARGS__';
            }
            if (params.some((x) => !/^[A-Za-z_$][\w$]*$/.test(x))) throw fail(`the parameters of macro ${d[1]} must be names`);
          }
          flush();
          macros.set(d[1], { text: d[4].trim(), params, variadic, line, f, raws });
          break;
        }
        case 'undef':
          flush();
          macros.delete(rest.trim());
          break;
        case 'error':
          throw fail(`#error ${rest.trim()}`);
        case 'pragma':
          if (/^\s*once\b/.test(rest)) once.add(files[f]);
          break;
        case 'warning': case 'line': case 'ident': case '':
          break;
        default:
          throw fail(`invalid preprocessing directive #${dir}`);
      }
    }
    if (conds.length) throw new CompileError(`unterminated #if (it starts on line ${conds[conds.length - 1].line})`, lines[lines.length - 1].line, 1, f);
  };

  run(source, 0, 0);
  // Other .ino tabs are part of the sketch, and .cpp tabs are compiled with it.
  const rest = Object.keys(tabs).filter((n) => /\.(ino|cpp|c)$/i.test(n));
  for (const n of [...rest.filter((x) => /\.ino$/i.test(x)).sort(), ...rest.filter((x) => !/\.ino$/i.test(x)).sort()]) {
    if (files.includes(n)) continue;
    flush();
    run(tabs[n], files.push(n) - 1, 0);
  }
  flush();
  if (out.length > MOST_TOKENS) throw new CompileError('this sketch is too long for the simulator');
  return { toks: out, files, from };
}
