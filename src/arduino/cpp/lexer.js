// Sketch text → tokens. A token is { t, v, line, col, f, sp, raw? } with
// t: 'id' | 'num' | 'str' | 'char' | 'op', f: which file, sp: true after a space.
import { CompileError } from './errors.js';

const OP3 = new Set(['<<=', '>>=', '...']);
const OP2 = new Set(['->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::', '##']);
const OP1 = new Set('+-*/%<>=!&|^~?:;,.()[]{}#');
const ESC = { n: 10, t: 9, r: 13, '\\': 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11, '?': 63, e: 27 };
const SOFT = '\f'; // a line break that does not end the line (after a backslash)
const RAW = '\x02'; // marks a lifted-out raw string: RAW number RAW

const encoder = new TextEncoder();
/** Text the way a board holds it: one character per byte (UTF-8 for anything that isn't plain ASCII). */
export function toBytes(s) {
  let plain = true;
  for (let i = 0; i < s.length && plain; i++) plain = s.charCodeAt(i) < 128;
  if (plain) return s;
  let out = '';
  for (const b of encoder.encode(s)) out += String.fromCharCode(b);
  return out;
}

/**
 * Splits a file into lines [{ text, line }] with comments blanked out. Lines joined with a backslash
 * stay one line, and raw strings (R"(...)") are lifted out so their text is left alone.
 */
export function splitLines(src, f = 0) {
  src = src.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const raws = [];
  const lines = [];
  const n = src.length;
  let out = '';
  let i = 0;
  let line = 1; // physical line at i
  let first = 1; // physical line where the current logical line began
  const endLine = () => {
    lines.push({ text: out, line: first });
    out = '';
    first = ++line;
  };
  const soft = () => {
    out += SOFT;
    line++;
  };
  /** Length of a backslash-newline at i (spaces in between are forgiven), or 0. */
  const joined = () => {
    if (src[i] !== '\\') return 0;
    let j = i + 1;
    while (src[j] === ' ' || src[j] === '\t') j++;
    return src[j] === '\n' ? j + 1 - i : 0;
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '\n') {
      endLine();
      i++;
    } else if (c === '\\' && joined()) {
      i += joined();
      soft();
    } else if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') {
        const j = joined();
        if (j) {
          i += j;
          soft();
        } else {
          out += ' ';
          i++;
        }
      }
    } else if (c === '/' && d === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') endLine();
        else out += ' ';
        i++;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
    } else if (c === '"' && /(^|[^\w])(u8|u|U|L)?R$/.test(out.slice(-4))) {
      const m = /^"([^()\\\s]{0,16})\(/.exec(src.slice(i, i + 20));
      if (!m) throw new CompileError('a raw string starts like R"( or R"name(', line, 1, f);
      const end = src.indexOf(`)${m[1]}"`, i);
      if (end < 0) throw new CompileError(`unterminated raw string — it must end with )${m[1]}"`, line, 1, f);
      const text = src.slice(i + m[0].length, end);
      const breaks = text.split('\n').length - 1;
      out = out.replace(/(u8|u|U|L)?R$/, '') + RAW + raws.length + RAW;
      raws.push({ text, breaks });
      line += breaks;
      i = end + m[1].length + 2;
    } else if (c === "'" && /\d$/.test(out) && /[\da-fA-F]/.test(d ?? '') && /(^|[^\w])\d[\w']*$/.test(out.slice(-40))) {
      out += c; // 1'000'000
      i++;
    } else if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n && src[i] !== c && src[i] !== '\n') {
        const j = joined();
        if (j) {
          i += j;
          soft();
          continue;
        }
        if (src[i] === '\\' && i + 1 < n) out += src[i++];
        out += src[i++];
      }
      if (i < n && src[i] === c) {
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  lines.push({ text: out, line: first });
  return { lines, raws };
}

/** Reads the number at the start of s → token parts, with the length read. */
function number(s) {
  let m;
  const digits = (x) => x.replaceAll("'", '');
  if ((m = /^0[xX]([\da-fA-F](?:'?[\da-fA-F])*)([uUlL]*)/.exec(s))) return { n: m[0].length, v: parseInt(digits(m[1]), 16), hex: true, suf: m[2].toLowerCase() };
  if ((m = /^0[bB]([01](?:'?[01])*)([uUlL]*)/.exec(s))) return { n: m[0].length, v: parseInt(digits(m[1]), 2), hex: true, suf: m[2].toLowerCase() };
  m = /^((?:\d(?:'?\d)*)?\.\d*|\d(?:'?\d)*)([eE][+-]?\d+)?([fFlLuU]*)/.exec(s);
  const body = digits(m[1]) + (m[2] ?? '');
  if (/[.eE]/.test(body)) return { n: /u/i.test(m[3]) ? 0 : m[0].length, v: parseFloat(body), float: true, suf: m[3].toLowerCase() };
  const suf = m[3].toLowerCase();
  if (suf.includes('f')) return { n: 0 };
  if (/^0\d/.test(body)) return { n: /[89]/.test(body) ? 0 : m[0].length, v: parseInt(body, 8), hex: true, suf };
  return { n: m[0].length, v: parseInt(body, 10), suf };
}

/** Tokens of one line. */
export function lexLine(text, line, f = 0, raws = []) {
  const toks = [];
  const n = text.length;
  let i = 0;
  let start = 0; // where the current physical line begins in text
  let sp = false;
  const push = (t, v, from, more) => {
    toks.push({ t, v, line, col: from - start + 1, f, sp, ...more });
    sp = false;
  };
  const fail = (msg, at = i) => new CompileError(msg, line, at - start + 1, f);
  const escape = () => {
    i++; // the backslash
    const e = text[i];
    let m;
    if (e === 'x') {
      m = /^[\da-fA-F]+/.exec(text.slice(i + 1, i + 9));
      if (!m) throw fail('\\x used with no following hex digits');
      i += 1 + m[0].length;
      return String.fromCharCode(parseInt(m[0], 16) & 255);
    }
    if (e === 'u' && (m = /^[\da-fA-F]{4}/.exec(text.slice(i + 1)))) {
      i += 5;
      return toBytes(String.fromCharCode(parseInt(m[0], 16)));
    }
    if ((m = /^[0-7]{1,3}/.exec(text.slice(i, i + 3)))) {
      i += m[0].length;
      return String.fromCharCode(parseInt(m[0], 8) & 255);
    }
    i++;
    return String.fromCharCode(ESC[e] ?? (e ?? ' ').charCodeAt(0));
  };
  while (i < n) {
    const c = text[i];
    if (c === ' ' || c === '\t' || c === '\v') {
      i++;
      sp = true;
      continue;
    }
    if (c === SOFT) {
      line++;
      start = ++i;
      sp = true;
      continue;
    }
    const from = i;
    if (/[A-Za-z_$]/.test(c)) {
      const m = /^[\w$]+/.exec(text.slice(i, i + 200));
      i += m[0].length;
      push('id', m[0], from);
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
      const s = text.slice(i, i + 80);
      const { n: len, ...num } = number(s);
      if (!len || /\w/.test(s[len] ?? '')) throw fail(`invalid suffix on number "${/^[\w.']+/.exec(s)[0]}"`);
      i += len;
      push('num', num.v, from, { ...num, raw: s.slice(0, len) });
    } else if (c === '"') {
      i++;
      let s = '';
      while (i < n && text[i] !== '"') {
        if (text[i] === '\\') s += escape();
        else if (text[i] === SOFT) {
          line++;
          start = ++i;
        } else {
          const ch = String.fromCodePoint(text.codePointAt(i));
          s += toBytes(ch);
          i += ch.length;
        }
      }
      if (i >= n) throw fail('missing terminating " character', from);
      i++;
      push('str', s, from, { raw: text.slice(from, i) });
    } else if (c === "'") {
      i++;
      let v;
      if (text[i] === '\\') v = escape().charCodeAt(0);
      else if (text[i] === "'" || i >= n) throw fail('empty character constant', from);
      else v = text.charCodeAt(i++);
      if (text[i] !== "'") throw fail("missing terminating ' character (use \"double quotes\" for text)", from);
      i++;
      push('char', v > 255 ? 63 : v, from, { raw: text.slice(from, i) });
    } else if (c === RAW) {
      const m = /^\x02(\d+)\x02/.exec(text.slice(i, i + 12)); // eslint-disable-line no-control-regex
      const r = raws[+m[1]];
      push('str', toBytes(r.text), from, { raw: JSON.stringify(r.text) });
      line += r.breaks;
      i += m[0].length;
    } else {
      const op = OP3.has(text.substr(i, 3)) ? text.substr(i, 3) : OP2.has(text.substr(i, 2)) ? text.substr(i, 2) : OP1.has(c) ? c : null;
      if (!op) {
        const shown = c.charCodeAt(0) > 127 ? `'${c}' (copy-pasted quotes or symbols?)` : `'${c}'`;
        throw fail(`stray ${shown} in program`);
      }
      i += op.length;
      push('op', op, from);
    }
  }
  return toks;
}
