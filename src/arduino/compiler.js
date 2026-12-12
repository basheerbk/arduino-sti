// Arduino sketch → JavaScript translator.
//
// The simulator runs sketches without a real compiler: this file parses the subset of
// Arduino C++ that the kit needs (types, functions, arrays, String, control flow, the
// built-in functions and the kit libraries) and turns it into JavaScript generator
// functions. Generators let the program pause inside delay(), pulseIn() or a long loop
// so the virtual Uno (runtime.js) can keep time and run the circuit in between.
//
// Integer math follows the Uno's AVR rules (int is 16 bits, long is 32 bits, float and
// double are both 32-bit floats), so overflows behave like on the real board.

import { currentBoard } from '../boards.js';

export class CompileError extends Error {
  constructor(message, line = 1, col = 1) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

// ---------------------------------------------------------------- libraries and built-ins

/** Header → classes it provides. Anything else can't be used in the simulator. */
export const LIBRARIES = {
  'Arduino.h': [],
  'Wire.h': [],
  'Servo.h': ['Servo'],
  'LiquidCrystal_I2C.h': ['LiquidCrystal_I2C'],
  'DHT.h': ['DHT'],
  'DHT_U.h': [],
  'Adafruit_Sensor.h': [],
  'Stepper.h': ['Stepper'],
  'NewPing.h': ['NewPing'],
  'math.h': [],
  'stdlib.h': [],
  'string.h': [],
  'stdio.h': [],
  'avr/pgmspace.h': [],
};
const CLASS_HEADER = { Servo: 'Servo.h', LiquidCrystal_I2C: 'LiquidCrystal_I2C.h', DHT: 'DHT.h', Stepper: 'Stepper.h', NewPing: 'NewPing.h' };

const PRINT = { print: true };
/** Library classes: constructor argument kinds and methods { ret, gen (may pause), args, print }. */
export const LIB_META = {
  Servo: {
    ctor: [],
    methods: {
      attach: { ret: 'u8', args: ['u8', 'i16?', 'i16?'] },
      detach: { ret: 'void', args: [] },
      write: { ret: 'void', args: ['i16'] },
      writeMicroseconds: { ret: 'void', args: ['i16'] },
      read: { ret: 'i16', args: [] },
      readMicroseconds: { ret: 'i16', args: [] },
      attached: { ret: 'bool', args: [] },
    },
  },
  LiquidCrystal_I2C: {
    ctor: ['u8', 'u8', 'u8'],
    methods: {
      init: { ret: 'void', gen: true, args: [] },
      begin: { ret: 'void', gen: true, args: ['u8?', 'u8?', 'u8?'] },
      clear: { ret: 'void', args: [] },
      home: { ret: 'void', args: [] },
      setCursor: { ret: 'void', args: ['u8', 'u8'] },
      print: { ret: 'u16', ...PRINT },
      println: { ret: 'u16', ...PRINT },
      write: { ret: 'u16', args: ['u8'] },
      backlight: { ret: 'void', args: [] },
      noBacklight: { ret: 'void', args: [] },
      setBacklight: { ret: 'void', args: ['u8'] },
      display: { ret: 'void', args: [] },
      noDisplay: { ret: 'void', args: [] },
      cursor: { ret: 'void', args: [] },
      noCursor: { ret: 'void', args: [] },
      cursor_on: { ret: 'void', args: [] },
      cursor_off: { ret: 'void', args: [] },
      blink: { ret: 'void', args: [] },
      noBlink: { ret: 'void', args: [] },
      blink_on: { ret: 'void', args: [] },
      blink_off: { ret: 'void', args: [] },
      scrollDisplayLeft: { ret: 'void', args: [] },
      scrollDisplayRight: { ret: 'void', args: [] },
      leftToRight: { ret: 'void', args: [] },
      rightToLeft: { ret: 'void', args: [] },
      autoscroll: { ret: 'void', args: [] },
      noAutoscroll: { ret: 'void', args: [] },
      createChar: { ret: 'void', args: ['u8', 'arr'] },
    },
  },
  DHT: {
    ctor: ['u8', 'u8', 'u8?'],
    methods: {
      begin: { ret: 'void', args: ['u8?'] },
      read: { ret: 'bool', gen: true, args: ['bool?'] },
      readTemperature: { ret: 'f', gen: true, args: ['bool?', 'bool?'] },
      readHumidity: { ret: 'f', gen: true, args: ['bool?'] },
      computeHeatIndex: { ret: 'f', args: ['f', 'f', 'bool?'] },
      convertCtoF: { ret: 'f', args: ['f'] },
      convertFtoC: { ret: 'f', args: ['f'] },
    },
  },
  Stepper: {
    ctor: ['i16', 'u8', 'u8', 'u8?', 'u8?'],
    methods: {
      setSpeed: { ret: 'void', args: ['u32'] },
      step: { ret: 'void', gen: true, args: ['i16'] },
      version: { ret: 'i16', args: [] },
    },
  },
  NewPing: {
    ctor: ['u8', 'u8', 'u16?'],
    methods: {
      ping: { ret: 'u32', gen: true, args: ['u16?'] },
      ping_cm: { ret: 'u32', gen: true, args: ['u16?'] },
      ping_in: { ret: 'u32', gen: true, args: ['u16?'] },
      ping_median: { ret: 'u32', gen: true, args: ['u8?', 'u16?'] },
      convert_cm: { ret: 'u32', args: ['u32'] },
      convert_in: { ret: 'u32', args: ['u32'] },
    },
  },
};

const SERIAL_META = {
  begin: { ret: 'void', args: ['u32', 'u8?'] },
  end: { ret: 'void', args: [] },
  print: { ret: 'u16', gen: true, ...PRINT },
  println: { ret: 'u16', gen: true, ...PRINT },
  write: { ret: 'u16', gen: true, ...PRINT },
  available: { ret: 'i16', args: [] },
  availableForWrite: { ret: 'i16', args: [] },
  read: { ret: 'i16', args: [] },
  peek: { ret: 'i16', args: [] },
  flush: { ret: 'void', gen: true, args: [] },
  setTimeout: { ret: 'void', args: ['u32'] },
  readString: { ret: 'String', gen: true, args: [] },
  readStringUntil: { ret: 'String', gen: true, args: ['char'] },
  parseInt: { ret: 'i32', gen: true, args: [] },
  parseFloat: { ret: 'f', gen: true, args: [] },
  find: { ret: 'bool', gen: true, args: ['cstr'] },
};

const WIRE_META = {
  begin: { ret: 'void', args: ['u8?'] },
  end: { ret: 'void', args: [] },
  setClock: { ret: 'void', args: ['u32'] },
  beginTransmission: { ret: 'void', args: ['u8'] },
  write: { ret: 'u16', args: ['u8'] },
  endTransmission: { ret: 'u8', args: ['bool?'] },
  requestFrom: { ret: 'u8', args: ['u8', 'u8', 'bool?'] },
  available: { ret: 'i16', args: [] },
  read: { ret: 'i16', args: [] },
};

const CONSTANTS = {
  HIGH: [1, 'i16'], LOW: [0, 'i16'],
  INPUT: [0, 'u8'], OUTPUT: [1, 'u8'], INPUT_PULLUP: [2, 'u8'],
  LED_BUILTIN: [13, 'u8'],
  A0: [14, 'u8'], A1: [15, 'u8'], A2: [16, 'u8'], A3: [17, 'u8'], A4: [18, 'u8'], A5: [19, 'u8'],
  SDA: [18, 'u8'], SCL: [19, 'u8'],
  CHANGE: [1, 'u8'], FALLING: [2, 'u8'], RISING: [3, 'u8'],
  DEC: [10, 'i16'], HEX: [16, 'i16'], OCT: [8, 'i16'], BIN: [2, 'i16'],
  LSBFIRST: [0, 'u8'], MSBFIRST: [1, 'u8'],
  NULL: [0, 'i16'],
  SERIAL_8N1: [6, 'u8'],
  DHT11: [11, 'u8'], DHT12: [12, 'u8'], DHT21: [21, 'u8'], DHT22: [22, 'u8'], AM2301: [21, 'u8'],
  US_ROUNDTRIP_CM: [57, 'u16'], US_ROUNDTRIP_IN: [146, 'u16'], NO_ECHO: [0, 'u16'], MAX_SENSOR_DISTANCE: [500, 'u16'],
  INT_MAX: [32767, 'i16'], INT_MIN: [-32768, 'i16'], UINT_MAX: [65535, 'u16'],
  LONG_MAX: [2147483647, 'i32'], LONG_MIN: [-2147483648, 'i32'], ULONG_MAX: [4294967295, 'u32'],
  PI: [Math.PI, 'f'], HALF_PI: [Math.PI / 2, 'f'], TWO_PI: [Math.PI * 2, 'f'],
  DEG_TO_RAD: [Math.PI / 180, 'f'], RAD_TO_DEG: [180 / Math.PI, 'f'], EULER: [Math.E, 'f'],
  M_PI: [Math.PI, 'f'],
};
// What an ESP32 sketch sees differently. Its int is 32 bits, as is every small value in a sum.
const ESP32_CONSTANTS = {
  ...CONSTANTS,
  LED_BUILTIN: [2, 'u8'],
  A0: [36, 'u8'], A3: [39, 'u8'], A4: [32, 'u8'], A5: [33, 'u8'], A6: [34, 'u8'], A7: [35, 'u8'],
  SDA: [21, 'u8'], SCL: [22, 'u8'],
  INT_MAX: [2147483647, 'i32'], INT_MIN: [-2147483648, 'i32'], UINT_MAX: [4294967295, 'u32'],
};
delete ESP32_CONSTANTS.A1; // ADC pins that the DevKit does not bring out
delete ESP32_CONSTANTS.A2;
let consts = CONSTANTS;
let wide = false; // true while compiling for a board with 32-bit ints

const FLOAT_CONSTS = { NAN: 'NaN', INFINITY: 'Infinity' };

/** Every name the editor can suggest. */
export const KNOWN_NAMES = {
  constants: Object.keys(CONSTANTS).concat(Object.keys(FLOAT_CONSTS)),
};

// ---------------------------------------------------------------- types

const INT_RANGE = {
  bool: [0, 1], char: [-128, 127], i8: [-128, 127], u8: [0, 255],
  i16: [-32768, 32767], u16: [0, 65535], i32: [-2147483648, 2147483647], u32: [0, 4294967295],
};
const SIZE = { bool: 1, char: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f: 4, cstr: 2, String: 6 };
const TYPE_NAME = {
  void: 'void', bool: 'bool', char: 'char', i8: 'int8_t', u8: 'byte', i16: 'int', u16: 'unsigned int',
  i32: 'long', u32: 'unsigned long', f: 'float', String: 'String', cstr: 'const char*',
};

const T = (k, dims = []) => ({ k, dims });
const isInt = (t) => !t.dims.length && t.k in INT_RANGE;
const isNum = (t) => isInt(t) || (!t.dims.length && t.k === 'f');
const isStr = (t) => !t.dims.length && (t.k === 'String' || t.k === 'cstr');
const isCharArr = (t) => t.dims.length === 1 && t.k === 'char';
const isObj = (t) => t.k.startsWith('obj:');
const typeName = (t) => {
  if (isObj(t)) return t.k.slice(4);
  const base = TYPE_NAME[t.k] ?? t.k;
  return base + t.dims.map((d) => `[${d ?? ''}]`).join('');
};
const RANK = { i16: 0, u16: 1, i32: 2, u32: 3 };
const promote = (k) => (k === 'f' ? 'f' : k === 'i32' || k === 'u32' ? k : wide ? 'i32' : k === 'u16' ? k : 'i16');

function wrapInt(c, k) {
  switch (k) {
    case 'char':
    case 'i8': return `(${c}<<24>>24)`;
    case 'u8': return `(${c}&255)`;
    case 'i16': return `(${c}<<16>>16)`;
    case 'u16': return `(${c}&65535)`;
    case 'i32': return `(${c}|0)`;
    case 'u32': return `(${c}>>>0)`;
    case 'bool': return `!!(${c})`;
  }
  return c;
}

// ---------------------------------------------------------------- preprocessor

function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i++;
      }
    } else if (c === '/' && d === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
    } else if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\' && i + 1 < n) {
          out += src[i];
          i++;
        }
        out += src[i];
        i++;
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
  return out;
}

function preprocess(src) {
  const lines = stripComments(src.replace(/\r\n?/g, '\n')).split('\n');
  const macros = new Map();
  const classes = new Set();
  const includes = new Set();
  const cond = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*#\s*(\w*)(.*)$/.exec(lines[i]);
    const active = cond.every((c) => c.active);
    if (!m) {
      if (!active) lines[i] = '';
      continue;
    }
    const line = i + 1;
    let rest = m[2];
    lines[i] = '';
    while (rest.endsWith('\\') && i + 1 < lines.length) {
      rest = rest.slice(0, -1) + ' ' + lines[i + 1];
      lines[++i] = '';
    }
    const dir = m[1];
    if (dir === 'ifdef' || dir === 'ifndef') {
      const has = macros.has(rest.trim());
      const ok = dir === 'ifdef' ? has : !has;
      cond.push({ active: ok, taken: ok });
      continue;
    }
    if (dir === 'if') {
      const e = rest.trim();
      let ok = true;
      const def = /^!?\s*defined\s*\(?\s*(\w+)\s*\)?$/.exec(e);
      if (def) ok = macros.has(def[1]) !== e.startsWith('!');
      else if (/^0+$/.test(e)) ok = false;
      cond.push({ active: ok, taken: ok });
      continue;
    }
    if (dir === 'elif' || dir === 'else') {
      const top = cond[cond.length - 1];
      if (!top) throw new CompileError(`#${dir} without #if`, line);
      top.active = !top.taken;
      if (top.active) top.taken = true;
      continue;
    }
    if (dir === 'endif') {
      if (!cond.pop()) throw new CompileError('#endif without #if', line);
      continue;
    }
    if (!active) continue;
    if (dir === 'include') {
      const inc = /^\s*[<"]([^>"]+)[>"]/.exec(rest);
      if (!inc) throw new CompileError('#include expects <FILENAME> or "FILENAME"', line);
      const name = inc[1].trim() === 'ESP32Servo.h' ? 'Servo.h' : inc[1].trim();
      if (!(name in LIBRARIES)) {
        const avail = ['Servo.h', 'LiquidCrystal_I2C.h', 'DHT.h', 'Stepper.h', 'NewPing.h', 'Wire.h'].join(', ');
        throw new CompileError(`"${name}" isn't available in the simulator — only the kit's libraries are: ${avail}`, line);
      }
      includes.add(name);
      for (const c of LIBRARIES[name]) classes.add(c);
    } else if (dir === 'define') {
      const d = /^\s+([A-Za-z_]\w*)(\()?(.*)$/.exec(rest);
      if (!d) throw new CompileError('macro names must be identifiers', line);
      if (d[2]) throw new CompileError(`Function-like macros (#define ${d[1]}(...)) aren't supported in the simulator — write a function instead`, line);
      macros.set(d[1], { text: d[3].trim(), line });
    } else if (dir === 'undef') {
      macros.delete(rest.trim());
    } else if (dir === 'error') {
      throw new CompileError(`#error ${rest.trim()}`, line);
    } else if (dir === 'pragma' || dir === 'warning' || dir === 'line' || dir === '') {
      // ignored
    } else {
      throw new CompileError(`invalid preprocessing directive #${dir}`, line);
    }
  }
  if (cond.length) throw new CompileError('unterminated #if', lines.length);
  return { text: lines.join('\n'), macros, classes, includes };
}

// ---------------------------------------------------------------- lexer

const OPS = [
  '<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::',
  '+', '-', '*', '/', '%', '<', '>', '=', '!', '&', '|', '^', '~', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}',
];
const ESC = { n: 10, t: 9, r: 13, 0: 0, '\\': 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11, '?': 63 };

function lex(text, lineBase = 1, colBase = 1) {
  const toks = [];
  let i = 0;
  let line = lineBase;
  let lineStart = 0;
  const n = text.length;
  const col = () => i - lineStart + colBase;
  const readEscape = () => {
    // at backslash
    i++;
    const e = text[i];
    if (e === 'x') {
      const m = /^[0-9a-fA-F]{1,2}/.exec(text.slice(i + 1));
      if (!m) throw new CompileError('\\x used with no following hex digits', line, col());
      i += 1 + m[0].length;
      return parseInt(m[0], 16);
    }
    if (/[0-7]/.test(e)) {
      const m = /^[0-7]{1,3}/.exec(text.slice(i));
      i += m[0].length;
      return parseInt(m[0], 8) & 255;
    }
    i++;
    return ESC[e] ?? e.charCodeAt(0);
  };
  while (i < n) {
    const c = text[i];
    if (c === '\n') {
      line++;
      i++;
      lineStart = i;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') {
      i++;
      continue;
    }
    const start = { line, col: col() };
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(text.slice(i, i + 200));
      toks.push({ t: 'id', v: m[0], ...start });
      i += m[0].length;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1]))) {
      const s = text.slice(i, i + 80);
      let m;
      let tok;
      if ((m = /^0[xX]([0-9a-fA-F]+)([uUlL]*)/.exec(s))) {
        tok = { t: 'num', v: parseInt(m[1], 16), hex: true, suf: m[2].toLowerCase() };
      } else if ((m = /^0[bB]([01]+)([uUlL]*)/.exec(s))) {
        tok = { t: 'num', v: parseInt(m[1], 2), hex: true, suf: m[2].toLowerCase() };
      } else if ((m = /^(\d+\.\d*|\.\d+|\d+)([eE][+-]?\d+)?([fFlLuU]*)/.exec(s))) {
        const body = m[1] + (m[2] ?? '');
        const float = /[.eE]/.test(body) || /f/i.test(m[3]) && /[.eE]/.test(body);
        if (float) tok = { t: 'num', v: parseFloat(body), float: true, suf: '' };
        else if (/^0\d/.test(m[1])) tok = { t: 'num', v: parseInt(m[1], 8), hex: true, suf: m[3].toLowerCase() };
        else tok = { t: 'num', v: parseInt(m[1], 10), suf: m[3].toLowerCase() };
      }
      if (/[A-Za-z_0-9]/.test(s[m[0].length] ?? '')) throw new CompileError(`invalid suffix on number "${/^[\w.]+/.exec(s)[0]}"`, line, col());
      toks.push({ ...tok, ...start });
      i += m[0].length;
      continue;
    }
    if (c === '"') {
      i++;
      let s = '';
      while (i < n && text[i] !== '"') {
        if (text[i] === '\n') throw new CompileError('missing terminating " character', start.line, start.col);
        if (text[i] === '\\') s += String.fromCharCode(readEscape());
        else s += text[i++];
      }
      if (i >= n) throw new CompileError('missing terminating " character', start.line, start.col);
      i++;
      toks.push({ t: 'str', v: s, ...start });
      continue;
    }
    if (c === "'") {
      i++;
      let v;
      if (text[i] === '\\') v = readEscape();
      else if (text[i] === "'" || text[i] === '\n' || i >= n) throw new CompileError('empty character constant', start.line, start.col);
      else v = text.charCodeAt(i++);
      if (text[i] !== "'") throw new CompileError("missing terminating ' character (use \"double quotes\" for text)", start.line, start.col);
      i++;
      toks.push({ t: 'char', v: v > 127 && v < 256 ? v - 256 : v > 255 ? 63 : v, ...start });
      continue;
    }
    const op = OPS.find((o) => text.startsWith(o, i));
    if (!op) {
      const shown = c.charCodeAt(0) > 127 ? `'${c}' (copy-pasted quotes or symbols?)` : `'${c}'`;
      throw new CompileError(`stray ${shown} in program`, line, col());
    }
    toks.push({ t: 'op', v: op, ...start });
    i += op.length;
  }
  return toks;
}

function expandMacros(toks, macros) {
  const out = [];
  const cache = new Map();
  const expand = (list, active) => {
    for (const tok of list) {
      if (tok.t === 'id' && macros.has(tok.v) && !active.has(tok.v)) {
        if (!cache.has(tok.v)) {
          const m = macros.get(tok.v);
          try {
            cache.set(tok.v, lex(m.text, m.line));
          } catch (e) {
            if (e instanceof CompileError) e.line = m.line;
            throw e;
          }
        }
        const body = cache.get(tok.v).map((t) => ({ ...t, line: tok.line, col: tok.col }));
        active.add(tok.v);
        expand(body, active);
        active.delete(tok.v);
      } else out.push(tok);
    }
  };
  expand(toks, new Set());
  return out;
}

// ---------------------------------------------------------------- parser

const TYPE_WORDS = new Set([
  'void', 'bool', 'boolean', 'char', 'byte', 'int', 'short', 'long', 'unsigned', 'signed', 'float', 'double', 'word',
  'String', 'size_t', 'uint8_t', 'int8_t', 'uint16_t', 'int16_t', 'uint32_t', 'int32_t', 'uint64_t', 'int64_t',
]);
const QUALIFIERS = new Set(['const', 'volatile', 'static', 'inline', 'extern', 'register', 'constexpr', 'unsigned', 'signed']);
const UNSUPPORTED = {
  struct: 'struct', class: 'class', union: 'union', template: 'templates', typedef: 'typedef', namespace: 'namespaces',
  using: 'using', new: 'new', delete: 'delete', goto: 'goto', try: 'exceptions', throw: 'exceptions', operator: 'operator overloading',
  virtual: 'classes', public: 'classes', private: 'classes',
};

class Parser {
  constructor(toks, classes) {
    this.toks = toks;
    this.p = 0;
    this.classes = classes;
    this.enums = new Set();
    this.eof = { t: 'eof', v: '<end of file>', line: toks.length ? toks[toks.length - 1].line : 1, col: 1 };
  }
  peek(o = 0) {
    return this.toks[this.p + o] ?? this.eof;
  }
  next() {
    return this.toks[this.p++] ?? this.eof;
  }
  is(v, o = 0) {
    const t = this.peek(o);
    return (t.t === 'op' || t.t === 'id') && t.v === v;
  }
  accept(v) {
    if (this.is(v)) return this.next();
    return null;
  }
  err(msg, tok = this.peek()) {
    return new CompileError(msg, tok.line, tok.col);
  }
  expect(v) {
    if (this.is(v)) return this.next();
    const tok = this.peek();
    if (v === ';' || v === ')' || v === ']') {
      // gcc points at the end of the previous token for a missing ';'
      const prev = this.toks[this.p - 1] ?? tok;
      throw new CompileError(`expected '${v}' before '${tok.v}'`, prev.line, prev.col + String(prev.v ?? '').length);
    }
    throw this.err(`expected '${v}' before '${tok.v}'`);
  }
  ident(what = 'identifier') {
    const t = this.peek();
    if (t.t !== 'id') throw this.err(`expected ${what} before '${t.v}'`);
    if (UNSUPPORTED[t.v]) throw this.err(`${UNSUPPORTED[t.v]} aren't supported in the simulator`);
    return this.next().v;
  }

  isTypeWord(t) {
    return t.t === 'id' && (TYPE_WORDS.has(t.v) || this.classes.has(t.v) || this.enums.has(t.v) || t.v === 'enum');
  }
  /** Is there "type words [*] )" starting at offset o? (a cast or sizeof(type)) */
  isCastAhead(o) {
    let i = o;
    let any = false;
    for (;;) {
      const t = this.peek(i);
      if (t.t === 'id' && (this.isTypeWord(t) || QUALIFIERS.has(t.v))) {
        any = true;
        i++;
      } else if (any && t.t === 'op' && t.v === '*') i++;
      else break;
    }
    return any && this.is(')', i);
  }
  isDeclStart() {
    const t = this.peek();
    if (t.t !== 'id') return false;
    if (QUALIFIERS.has(t.v)) return true;
    if (this.isTypeWord(t)) return !this.is('(', 1) && !this.is('.', 1) && !this.is('::', 1);
    // A library class used without its #include
    if (CLASS_HEADER[t.v] && this.peek(1).t === 'id') {
      throw this.err(`'${t.v}' does not name a type — add #include <${CLASS_HEADER[t.v]}> at the top`);
    }
    return false;
  }

  /** Declaration specifiers → { t, isStatic, isConst } */
  declSpec() {
    const start = this.peek();
    let unsigned = false, signed = false, longs = 0, short = false, base = null, isStatic = false, isConst = false;
    for (;;) {
      const t = this.peek();
      if (t.t !== 'id') break;
      const v = t.v;
      if (v === 'const' || v === 'constexpr') isConst = true;
      else if (v === 'static') isStatic = true;
      else if (v === 'volatile' || v === 'inline' || v === 'extern' || v === 'register' || v === 'PROGMEM') {
        // no effect here
      } else if (v === 'unsigned') unsigned = true;
      else if (v === 'signed') signed = true;
      else if (v === 'long') longs++;
      else if (v === 'short') short = true;
      else if (v === 'enum') {
        this.next();
        const name = this.ident('enum name');
        if (!this.enums.has(name)) throw this.err(`'enum ${name}' has not been declared`);
        base = 'i16';
        continue;
      } else if (!base && (TYPE_WORDS.has(v) || this.classes.has(v) || this.enums.has(v))) {
        base = v;
      } else break;
      this.next();
    }
    let k;
    if (base === null) {
      if (longs) k = unsigned ? 'u32' : 'i32';
      else if (unsigned) k = wide ? 'u32' : 'u16';
      else if (signed || short) k = signed && wide ? 'i32' : 'i16';
      else throw this.err(`expected a type before '${start.v}'`, start);
    } else if (this.classes.has(base)) k = 'obj:' + base;
    else if (this.enums.has(base)) k = wide ? 'i32' : 'i16';
    else {
      k = {
        void: 'void', bool: 'bool', boolean: 'bool', char: unsigned ? 'u8' : signed ? 'i8' : 'char', byte: 'u8', uint8_t: 'u8', int8_t: 'i8',
        int: longs || wide ? (unsigned ? 'u32' : 'i32') : unsigned ? 'u16' : 'i16', short: unsigned ? 'u16' : 'i16', int16_t: 'i16', uint16_t: 'u16', word: 'u16',
        size_t: wide ? 'u32' : 'u16', long: unsigned ? 'u32' : 'i32', int32_t: 'i32', uint32_t: 'u32', int64_t: 'i32', uint64_t: 'u32',
        float: 'f', double: 'f', String: 'String',
      }[base];
    }
    // pointers: only char* (C strings)
    while (this.is('*')) {
      const star = this.next();
      if (k === 'char' || k === 'u8' || k === 'i8') k = 'cstr';
      else throw this.err(`Pointers aren't supported in the simulator (only char* text strings)`, star);
      while (this.accept('const'));
    }
    if (this.is('&')) throw this.err(`References (&) aren't supported in the simulator — return the value or use a global variable`);
    return { t: T(k), isStatic, isConst, line: start.line };
  }

  parseProgram() {
    const items = [];
    while (this.peek().t !== 'eof') {
      if (this.accept(';')) continue;
      const tok = this.peek();
      if (tok.t === 'id' && UNSUPPORTED[tok.v]) throw this.err(`${UNSUPPORTED[tok.v]} aren't supported in the simulator`);
      if (this.is('enum') && (this.peek(1).t === 'id' && this.is('{', 2) || this.is('{', 1))) {
        items.push(this.parseEnum());
        continue;
      }
      if (!this.isDeclStart()) {
        if (tok.t === 'id' && this.is('(', 1)) throw this.err(`expected a return type before '${tok.v}' (for example: void ${tok.v}(...))`);
        if (tok.t === 'id' && this.peek(1).t === 'id') throw this.err(`'${tok.v}' does not name a type`);
        throw this.err(`expected a declaration before '${tok.v}'`);
      }
      const spec = this.declSpec();
      const nameTok = this.peek();
      const name = this.ident();
      if (this.is('(') && !isObj(spec.t)) items.push(this.parseFunction(spec, name, nameTok));
      else {
        items.push(this.parseDeclRest(spec, name, nameTok, true));
      }
    }
    return items;
  }

  parseEnum() {
    const line = this.next().line;
    let name = null;
    if (this.peek().t === 'id') name = this.next().v;
    if (name) this.enums.add(name);
    this.expect('{');
    const members = [];
    while (!this.is('}')) {
      const tok = this.peek();
      const id = this.ident('enumerator');
      let value = null;
      if (this.accept('=')) value = this.parseAssign();
      members.push({ name: id, value, line: tok.line, col: tok.col });
      if (!this.accept(',')) break;
    }
    this.expect('}');
    const vars = [];
    while (this.peek().t === 'id') {
      const tok = this.peek();
      vars.push({ name: this.next().v, line: tok.line, col: tok.col });
      if (!this.accept(',')) break;
    }
    this.expect(';');
    return { k: 'enum', name, members, vars, line };
  }

  parseFunction(spec, name, nameTok) {
    this.expect('(');
    const params = [];
    if (this.is('void') && this.is(')', 1)) this.next();
    while (!this.is(')')) {
      const ps = this.declSpec();
      let pname = null;
      const ptok = this.peek();
      if (this.peek().t === 'id') pname = this.next().v;
      const dims = [];
      while (this.accept('[')) {
        dims.push(this.is(']') ? null : this.parseExpr());
        this.expect(']');
      }
      let def = null;
      if (this.accept('=')) def = this.parseAssign();
      params.push({ t: ps.t, name: pname, dims, def, line: ptok.line, col: ptok.col });
      if (!this.accept(',')) break;
    }
    this.expect(')');
    while (this.accept('const'));
    if (this.accept(';')) return { k: 'proto', name, ret: spec.t, params, line: nameTok.line };
    if (!this.is('{')) throw this.err(`expected '{' to start the body of ${name}()`);
    const body = this.parseBlock();
    return { k: 'func', name, ret: spec.t, params, body, line: nameTok.line, col: nameTok.col };
  }

  /** After "type name": array dims, initializer, more declarators, ';' */
  parseDeclRest(spec, firstName, firstTok, global) {
    const decls = [];
    let name = firstName;
    let tok = firstTok;
    for (;;) {
      const dims = [];
      while (this.accept('[')) {
        dims.push(this.is(']') ? null : this.parseExpr());
        this.expect(']');
      }
      while (this.accept('PROGMEM'));
      let init = null;
      let ctorArgs = null;
      if (this.accept('=')) init = this.is('{') ? this.parseInitList() : this.parseAssign();
      else if (this.is('{') && !global) init = this.parseInitList();
      else if (this.is('{')) init = this.parseInitList();
      else if (this.is('(')) {
        this.next();
        ctorArgs = [];
        while (!this.is(')')) {
          ctorArgs.push(this.parseAssign());
          if (!this.accept(',')) break;
        }
        this.expect(')');
      }
      decls.push({ name, dims, init, ctorArgs, line: tok.line, col: tok.col });
      if (!this.accept(',')) break;
      // a following declarator may itself be a char* in "char *a, *b"
      while (this.accept('*'));
      tok = this.peek();
      name = this.ident();
    }
    this.expect(';');
    return { k: 'decl', spec, decls, line: firstTok.line };
  }

  parseInitList() {
    const tok = this.expect('{');
    const items = [];
    while (!this.is('}')) {
      items.push(this.is('{') ? this.parseInitList() : this.parseAssign());
      if (!this.accept(',')) break;
    }
    this.expect('}');
    return { k: 'initlist', items, line: tok.line, col: tok.col };
  }

  // ---------- statements

  parseBlock() {
    const tok = this.expect('{');
    const body = [];
    while (!this.is('}')) {
      if (this.peek().t === 'eof') throw new CompileError(`expected '}' at end of input (a '{' on line ${tok.line} is never closed)`, this.eof.line);
      body.push(this.parseStatement());
    }
    this.next();
    return { k: 'block', body, line: tok.line };
  }

  parseStatement() {
    const tok = this.peek();
    const line = tok.line;
    if (tok.t === 'op') {
      if (tok.v === '{') return this.parseBlock();
      if (tok.v === ';') {
        this.next();
        return { k: 'empty', line };
      }
    }
    if (tok.t === 'id') {
      switch (tok.v) {
        case 'if': {
          this.next();
          this.expect('(');
          const cond = this.parseExpr();
          this.expect(')');
          const then = this.parseStatement();
          const els = this.accept('else') ? this.parseStatement() : null;
          return { k: 'if', cond, then, els, line };
        }
        case 'while': {
          this.next();
          this.expect('(');
          const cond = this.parseExpr();
          this.expect(')');
          return { k: 'while', cond, body: this.parseStatement(), line };
        }
        case 'do': {
          this.next();
          const body = this.parseStatement();
          this.expect('while');
          this.expect('(');
          const cond = this.parseExpr();
          this.expect(')');
          this.expect(';');
          return { k: 'do', cond, body, line };
        }
        case 'for': {
          this.next();
          this.expect('(');
          let init = null;
          if (this.accept(';')) init = null;
          else if (this.isDeclStart()) {
            const spec = this.declSpec();
            const nt = this.peek();
            init = this.parseDeclRest(spec, this.ident(), nt, false);
          } else {
            init = { k: 'expr', e: this.parseExpr(), line };
            this.expect(';');
          }
          const cond = this.is(';') ? null : this.parseExpr();
          this.expect(';');
          const step = this.is(')') ? null : this.parseExpr();
          this.expect(')');
          return { k: 'for', init, cond, step, body: this.parseStatement(), line };
        }
        case 'switch': {
          this.next();
          this.expect('(');
          const e = this.parseExpr();
          this.expect(')');
          this.expect('{');
          const cases = [];
          let cur = null;
          while (!this.is('}')) {
            const ct = this.peek();
            if (this.accept('case')) {
              const v = this.parseCond();
              this.expect(':');
              cur = { v, body: [], line: ct.line, col: ct.col };
              cases.push(cur);
            } else if (this.accept('default')) {
              this.expect(':');
              cur = { v: null, body: [], line: ct.line };
              cases.push(cur);
            } else {
              if (!cur) throw this.err(`statement before the first 'case' label`);
              cur.body.push(this.parseStatement());
            }
          }
          this.next();
          return { k: 'switch', e, cases, line };
        }
        case 'break':
        case 'continue':
          this.next();
          this.expect(';');
          return { k: tok.v, line };
        case 'return': {
          this.next();
          const e = this.is(';') ? null : this.parseExpr();
          this.expect(';');
          return { k: 'return', e, line, col: tok.col };
        }
        case 'else':
          throw this.err(`'else' without a previous 'if'`);
        case 'case':
        case 'default':
          throw this.err(`'${tok.v}' label not within a switch statement`);
      }
      if (UNSUPPORTED[tok.v]) throw this.err(`${UNSUPPORTED[tok.v]} aren't supported in the simulator`);
      if (this.is('enum') && this.peek(1).t === 'id' && this.is('{', 2)) throw this.err('declare enums outside of functions');
      if (this.isDeclStart()) {
        const spec = this.declSpec();
        const nt = this.peek();
        return this.parseDeclRest(spec, this.ident(), nt, false);
      }
    }
    const e = this.parseExpr();
    this.expect(';');
    return { k: 'expr', e, line };
  }

  // ---------- expressions

  parseExpr() {
    let e = this.parseAssign();
    while (this.is(',')) {
      const tok = this.next();
      e = { k: 'comma', a: e, b: this.parseAssign(), line: tok.line, col: tok.col };
    }
    return e;
  }
  parseAssign() {
    const left = this.parseCond();
    const tok = this.peek();
    if (tok.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(tok.v)) {
      this.next();
      return { k: 'assign', op: tok.v, a: left, b: this.parseAssign(), line: tok.line, col: tok.col };
    }
    return left;
  }
  parseCond() {
    const c = this.parseBin(0);
    if (this.is('?')) {
      const tok = this.next();
      const a = this.parseExpr();
      this.expect(':');
      const b = this.parseAssign();
      return { k: 'cond', c, a, b, line: tok.line, col: tok.col };
    }
    return c;
  }
  parseBin(level) {
    const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    if (level >= LEVELS.length) return this.parseUnary();
    let a = this.parseBin(level + 1);
    for (;;) {
      const tok = this.peek();
      if (tok.t === 'op' && LEVELS[level].includes(tok.v)) {
        this.next();
        a = { k: 'bin', op: tok.v, a, b: this.parseBin(level + 1), line: tok.line, col: tok.col };
      } else return a;
    }
  }
  parseUnary() {
    const tok = this.peek();
    if (tok.t === 'op') {
      if (['!', '~', '-', '+'].includes(tok.v)) {
        this.next();
        return { k: 'un', op: tok.v, a: this.parseUnary(), line: tok.line, col: tok.col };
      }
      if (tok.v === '++' || tok.v === '--') {
        this.next();
        return { k: 'pre', op: tok.v, a: this.parseUnary(), line: tok.line, col: tok.col };
      }
      if (tok.v === '&') throw this.err(`Pointers aren't supported in the simulator (the & address operator)`);
      if (tok.v === '*') throw this.err(`Pointers aren't supported in the simulator (the * dereference operator)`);
      // cast: ( type ) expr
      if (tok.v === '(' && this.isCastAhead(1)) {
        this.next();
        const spec = this.declSpec();
        this.expect(')');
        return { k: 'cast', t: spec.t, a: this.parseUnary(), line: tok.line, col: tok.col };
      }
    }
    if (tok.t === 'id' && tok.v === 'sizeof') {
      this.next();
      if (this.is('(') && this.isCastAhead(1)) {
        this.next();
        const spec = this.declSpec();
        this.expect(')');
        return { k: 'sizeof', t: spec.t, line: tok.line, col: tok.col };
      }
      return { k: 'sizeof', a: this.parseUnary(), line: tok.line, col: tok.col };
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let e = this.parsePrimary();
    for (;;) {
      const tok = this.peek();
      if (tok.t !== 'op') return e;
      if (tok.v === '(') {
        this.next();
        const args = [];
        while (!this.is(')')) {
          args.push(this.parseAssign());
          if (!this.accept(',')) break;
        }
        this.expect(')');
        e = { k: 'call', f: e, args, line: tok.line, col: tok.col };
      } else if (tok.v === '[') {
        this.next();
        const i = this.parseExpr();
        this.expect(']');
        e = { k: 'index', a: e, i, line: tok.line, col: tok.col };
      } else if (tok.v === '.') {
        this.next();
        const nt = this.peek();
        e = { k: 'member', obj: e, name: this.ident('member name'), line: nt.line, col: nt.col };
      } else if (tok.v === '->') {
        throw this.err(`Pointers aren't supported in the simulator (use '.' instead of '->')`);
      } else if (tok.v === '++' || tok.v === '--') {
        this.next();
        e = { k: 'post', op: tok.v, a: e, line: tok.line, col: tok.col };
      } else return e;
    }
  }
  parsePrimary() {
    const tok = this.next();
    const at = { line: tok.line, col: tok.col };
    switch (tok.t) {
      case 'num':
        return { k: 'num', v: tok.v, float: !!tok.float, hex: !!tok.hex, suf: tok.suf, ...at };
      case 'char':
        return { k: 'char', v: tok.v, ...at };
      case 'str': {
        let s = tok.v;
        while (this.peek().t === 'str') s += this.next().v;
        return { k: 'str', v: s, ...at };
      }
      case 'id': {
        if (tok.v === 'true' || tok.v === 'false') return { k: 'bool', v: tok.v === 'true', ...at };
        if (UNSUPPORTED[tok.v]) throw new CompileError(`${UNSUPPORTED[tok.v]} aren't supported in the simulator`, tok.line, tok.col);
        // functional cast / constructor: int(x), float(x), String(x), byte(x)
        if ((TYPE_WORDS.has(tok.v) || this.classes.has(tok.v)) && this.is('(')) {
          let k = tok.v;
          this.next();
          const args = [];
          while (!this.is(')')) {
            args.push(this.parseAssign());
            if (!this.accept(',')) break;
          }
          this.expect(')');
          return { k: 'fcast', type: k, args, ...at };
        }
        if (this.is('::')) throw new CompileError(`'${tok.v}::' — namespaces and classes aren't supported in the simulator`, tok.line, tok.col);
        return { k: 'id', name: tok.v, ...at };
      }
      case 'op':
        if (tok.v === '(') {
          const e = this.parseExpr();
          this.expect(')');
          return e;
        }
        if (tok.v === '{') throw new CompileError(`unexpected '{' — brace lists can only initialize a variable`, tok.line, tok.col);
        throw new CompileError(`expected an expression before '${tok.v}'`, tok.line, tok.col);
      default:
        throw new CompileError(`expected an expression before ${tok.v}`, tok.line, tok.col);
    }
  }
}

// ---------------------------------------------------------------- code generator

const STMT_CYCLES = 8; // ~0.5 µs per statement
const ARRAY_CTOR = { char: 'Int8Array', i8: 'Int8Array', u8: 'Uint8Array', bool: 'Uint8Array', i16: 'Int16Array', u16: 'Uint16Array', i32: 'Int32Array', u32: 'Uint32Array', f: 'Float32Array' };

function isPure(e) {
  switch (e.k) {
    case 'num': case 'char': case 'str': case 'bool': case 'id': return true;
    case 'bin': return isPure(e.a) && isPure(e.b);
    case 'un': case 'cast': return isPure(e.a);
    case 'index': return isPure(e.a) && isPure(e.i);
    default: return false;
  }
}

class Gen {
  constructor(classes, includes) {
    this.classes = classes;
    this.includes = includes;
    this.globals = new Map();
    this.scopes = [];
    this.funcs = new Map();
    this.hoisted = []; // static locals: { js, init }
    this.errors = [];
    this.tempCount = 0;
    this.maxTemp = 0;
    this.staticN = 0;
    this.usesSerial = false;
    this.fn = null;
  }

  err(msg, node) {
    return new CompileError(msg, node?.line ?? 1, node?.col ?? 1);
  }

  // ---------- scopes

  lookup(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const s = this.scopes[i].get(name);
      if (s) return s;
    }
    return this.globals.get(name);
  }
  declare(name, sym, node) {
    const scope = this.scopes.length ? this.scopes[this.scopes.length - 1] : this.globals;
    if (scope.has(name)) throw this.err(`redeclaration of '${name}'`, node);
    if (!this.scopes.length && this.funcs.has(name)) throw this.err(`'${name}' is already a function`, node);
    scope.set(name, sym);
    return sym;
  }
  temp() {
    const t = `$t${this.tempCount++}`;
    this.maxTemp = Math.max(this.maxTemp, this.tempCount);
    return t;
  }

  // ---------- program

  program(items) {
    // Collect enums and function signatures first (Arduino adds prototypes automatically).
    for (const it of items) {
      if (it.k === 'func' || it.k === 'proto') {
        const prev = this.funcs.get(it.name);
        if (prev && prev.defined && it.k === 'func') throw this.err(`redefinition of '${it.name}()' — the simulator doesn't support overloaded functions`, it);
        const params = it.params.map((p) => ({ name: p.name, t: this.paramType(p), def: p.def, node: p }));
        if (!prev || it.k === 'func') this.funcs.set(it.name, { name: it.name, ret: it.ret, params, js: `f_${it.name}`, defined: it.k === 'func' || !!prev?.defined, proto: it.k === 'proto' });
      }
    }
    const out = ['"use strict";'];
    const init = [];
    let globalTemps = 0;
    const fnCode = [];
    for (const it of items) {
      try {
        if (it.k === 'decl') {
          this.fn = { name: '<global>', temps: 0 };
          this.tempCount = 0;
          this.maxTemp = 0;
          const { decl, initCode } = this.globalDecl(it);
          out.push(decl);
          if (initCode) init.push(initCode);
          globalTemps = Math.max(globalTemps, this.maxTemp);
        } else if (it.k === 'enum') {
          this.enumDecl(it);
        } else if (it.k === 'func') {
          fnCode.push(this.func(it));
        }
      } catch (e) {
        if (!(e instanceof CompileError)) throw e;
        this.errors.push(e);
        if (this.errors.length >= 8) break;
      }
    }
    if (!this.errors.length) {
      const setup = this.funcs.get('setup');
      const loop = this.funcs.get('loop');
      if (!setup?.defined) this.errors.push(new CompileError('Your sketch needs a setup() function: void setup() { ... }', 1));
      if (!loop?.defined) this.errors.push(new CompileError('Your sketch needs a loop() function: void loop() { ... }', 1));
    }
    for (const h of this.hoisted) out.push(`let ${h.js};`);
    out.push(...fnCode);
    const hoistInit = this.hoisted.map((h) => `${h.js} = ${h.init};`).join('\n');
    const gt = globalTemps ? `let ${[...Array(globalTemps).keys()].map((i) => '$t' + i).join(',')};` : '';
    out.push(`function* $init(){${gt}\n${init.join('\n')}\n${hoistInit}\n}`);
    const se = this.funcs.get('serialEvent')?.defined ? 'f_serialEvent' : 'null';
    out.push(`return { init: $init, setup: f_setup, loop: f_loop, serialEvent: ${se} };`);
    return out.join('\n');
  }

  paramType(p) {
    if (!p.dims.length) return p.t;
    if (isObj(p.t)) throw this.err('arrays of library objects aren\'t supported', p);
    return T(p.t.k, p.dims.map((d, i) => (i === 0 ? null : this.constInt(d, 'array size'))));
  }

  enumDecl(it) {
    let next = 0;
    for (const m of it.members) {
      if (m.value) {
        const v = this.constValue(m.value);
        if (v === undefined) throw this.err(`enumerator value for '${m.name}' is not an integer constant`, m);
        next = v;
      }
      this.declare(m.name, { js: String(next), t: T('i16'), constVal: next, isConst: true }, m);
      next++;
    }
    if (it.vars.length) throw this.err('declare enum variables separately: "State s = IDLE;"', it.vars[0]);
  }

  // ---------- declarations

  /** Resolves an array's dimensions (inferring the first one from the initializer). */
  arrayDims(d, spec) {
    const dims = d.dims.map((x) => (x === null ? null : this.constInt(x, 'array size')));
    if (dims[0] === null) {
      if (d.init?.k === 'initlist') dims[0] = d.init.items.length;
      else if (d.init?.k === 'str' && spec.t.k === 'char' && dims.length === 1) dims[0] = d.init.v.length + 1;
      else throw this.err(`array size missing in '${d.name}'`, d);
    }
    if (dims.slice(1).some((x) => x === null)) throw this.err(`array bound missing in '${d.name}' (only the first size can be left out)`, d);
    for (const x of dims) if (x < 0 || x > 4096) throw this.err(`array '${d.name}' has an invalid size ${x}`, d);
    const bytes = dims.reduce((a, b) => a * b, 1) * (SIZE[spec.t.k] ?? 2);
    if (bytes > 2048) throw this.err(`array '${d.name}' needs ${bytes} bytes but the Uno only has 2048 bytes of RAM`, d);
    return dims;
  }

  /** JS initial value for a declarator. */
  initValue(d, t, spec) {
    if (isObj(t)) {
      const cls = t.k.slice(4);
      const meta = LIB_META[cls];
      if (d.init) throw this.err(`use "${cls} ${d.name}(...);" to create a ${cls}`, d);
      const args = this.libArgs(d.ctorArgs ?? [], meta.ctor, `${cls} constructor`, d);
      return `new $lib.${cls}($${args.length ? ', ' + args.join(', ') : ''})`;
    }
    if (t.dims.length) {
      if (d.ctorArgs) throw this.err(`invalid initializer for array '${d.name}'`, d);
      if (d.init && d.init.k === 'str') {
        if (!isCharArr(t)) throw this.err(`a text string can only initialize a char array`, d.init);
        if (d.init.v.length >= t.dims[0] + 1) throw this.err(`initializer-string for '${d.name}' is too long (needs ${d.init.v.length + 1} chars)`, d.init);
        return `$.carr(${t.dims[0]}, ${JSON.stringify(d.init.v)})`;
      }
      if (d.init && d.init.k !== 'initlist') throw this.err(`arrays must be initialized with { ... }`, d.init);
      const build = (dims, init) => {
        if (init && init.k !== 'initlist') {
          if (init.k === 'str' && dims.length === 1 && t.k === 'char') return `$.carr(${dims[0]}, ${JSON.stringify(init.v)})`;
          throw this.err('expected { ... } for a nested array', init);
        }
        const items = init ? init.items : [];
        if (items.length > dims[0]) throw this.err(`too many initializers for '${typeName(t)}'`, init);
        if (dims.length > 1) {
          const rows = [];
          for (let i = 0; i < dims[0]; i++) rows.push(build(dims.slice(1), items[i] ?? null));
          return `[${rows.join(', ')}]`;
        }
        const el = T(t.k);
        const vals = items.map((it) => {
          if (it.k === 'initlist') throw this.err('too many braces around initializer', it);
          return this.convert(this.expr(it), el, it);
        });
        if (ARRAY_CTOR[t.k]) {
          if (!vals.length) return `new ${ARRAY_CTOR[t.k]}(${dims[0]})`;
          const arr = new Array(dims[0]).fill('0');
          vals.forEach((v, i) => (arr[i] = v));
          return `new ${ARRAY_CTOR[t.k]}([${arr.join(',')}])`;
        }
        const fill = t.k === 'String' || t.k === 'cstr' ? '""' : '0';
        const arr = new Array(dims[0]).fill(fill);
        vals.forEach((v, i) => (arr[i] = v));
        return `[${arr.join(', ')}]`;
      };
      return build(t.dims, d.init);
    }
    if (d.init?.k === 'initlist') {
      if (d.init.items.length !== 1) throw this.err(`scalar '${d.name}' initialized with a list`, d.init);
      return this.convert(this.expr(d.init.items[0]), t, d.init);
    }
    if (d.ctorArgs) {
      if (d.ctorArgs.length !== 1) throw this.err(`invalid initializer for '${d.name}'`, d);
      return this.convert(this.expr(d.ctorArgs[0]), t, d);
    }
    if (d.init) return this.convert(this.expr(d.init), t, d.init);
    return t.k === 'String' || t.k === 'cstr' ? '""' : t.k === 'bool' ? 'false' : '0';
  }

  checkDeclType(spec, d) {
    if (spec.t.k === 'void') throw this.err(`variable '${d.name}' declared void`, d);
    if (isObj(spec.t) && d.dims.length) throw this.err(`arrays of ${spec.t.k.slice(4)} objects aren't supported — declare them one by one`, d);
  }

  globalDecl(it) {
    const decls = [];
    const inits = [];
    for (const d of it.decls) {
      this.checkDeclType(it.spec, d);
      const t = d.dims.length ? T(it.spec.t.k, this.arrayDims(d, it.spec)) : it.spec.t;
      const js = `v_${d.name}`;
      const value = this.initValue(d, t, it.spec);
      const sym = { js, t, isConst: it.spec.isConst };
      if (it.spec.isConst && !t.dims.length && d.init && isNum(t)) {
        const cv = this.constValue(d.init);
        if (cv !== undefined) sym.constVal = isInt(t) ? Math.trunc(cv) : cv;
      }
      this.declare(d.name, sym, d);
      if (value.includes('yield') || value.includes('$t')) {
        decls.push(`let ${js};`);
        inits.push(`$.ln=${d.line};${js} = ${value};`);
      } else decls.push(`let ${js} = ${value};`);
    }
    return { decl: decls.join('\n'), initCode: inits.join('\n') };
  }

  localDecl(it) {
    const parts = [];
    for (const d of it.decls) {
      this.checkDeclType(it.spec, d);
      const t = d.dims.length ? T(it.spec.t.k, this.arrayDims(d, it.spec)) : it.spec.t;
      if (it.spec.isStatic) {
        const js = `s${++this.staticN}_${d.name}`;
        const saved = this.scopes;
        this.scopes = [];
        let value;
        const tc = this.tempCount;
        try {
          value = this.initValue(d, t, it.spec);
        } finally {
          this.scopes = saved;
          this.tempCount = tc;
        }
        if (value.includes('yield') || value.includes('$t')) throw this.err('static variables need a constant initial value', d);
        this.hoisted.push({ js, init: value });
        this.declare(d.name, { js, t, isConst: it.spec.isConst }, d);
        continue;
      }
      const value = this.initValue(d, t, it.spec);
      const js = `v_${d.name}`;
      const sym = { js, t, isConst: it.spec.isConst };
      if (it.spec.isConst && !t.dims.length && d.init && isNum(t)) {
        const cv = this.constValue(d.init);
        if (cv !== undefined) sym.constVal = cv;
      }
      this.declare(d.name, sym, d);
      parts.push(`${js} = ${value}`);
    }
    return parts.length ? `let ${parts.join(', ')};` : '';
  }

  // ---------- functions

  func(it) {
    const f = this.funcs.get(it.name);
    if (it.name === 'setup' || it.name === 'loop') {
      if (it.ret.k !== 'void' || it.params.length) throw this.err(`${it.name}() must be declared as: void ${it.name}()`, it);
    }
    this.fn = f;
    this.tempCount = 0;
    this.maxTemp = 0;
    this.scopes = [new Map()];
    const params = [];
    for (const p of f.params) {
      if (!p.name) throw this.err(`parameter name omitted in ${it.name}()`, p.node);
      if (p.t.k === 'void') throw this.err(`parameter '${p.name}' declared void`, p.node);
      this.declare(p.name, { js: `v_${p.name}`, t: p.t }, p.node);
      params.push(`v_${p.name}`);
    }
    const body = this.block(it.body, false);
    this.scopes = [];
    const temps = this.maxTemp ? `let ${[...Array(this.maxTemp).keys()].map((i) => '$t' + i).join(',')};` : '';
    return `function* ${f.js}(${params.join(', ')}){if(($.now+=12)>=$.lim)yield 0;${temps}\n${body}\n}`;
  }

  // ---------- statements

  block(b, newScope = true) {
    if (newScope) this.scopes.push(new Map());
    const out = [];
    for (const s of b.body) {
      try {
        out.push(this.stmt(s));
      } catch (e) {
        if (!(e instanceof CompileError)) throw e;
        this.errors.push(e);
        if (this.errors.length >= 8) throw e;
      }
    }
    if (newScope) this.scopes.pop();
    return out.join('\n');
  }

  /** Statement as its own scope (body of if/while/for). */
  sub(s) {
    if (s.k === 'block') return `{\n${this.block(s)}\n}`;
    if (s.k === 'decl') throw this.err('a declaration needs { } around it here', s);
    this.scopes.push(new Map());
    const c = this.stmt(s);
    this.scopes.pop();
    return `{${c}}`;
  }

  mark(s) {
    return `$.ln=${s.line};$.now+=${STMT_CYCLES};`;
  }

  cond(e) {
    const r = this.expr(e);
    if (r.t.dims.length && !isCharArr(r.t)) throw this.err('an array cannot be used as a condition', e);
    if (isObj(r.t)) throw this.err('could not convert an object to bool', e);
    if (r.t.k === 'void') throw this.err('void value not ignored as it ought to be', e);
    return r.c;
  }

  stmt(s) {
    switch (s.k) {
      case 'block':
        return `{\n${this.block(s)}\n}`;
      case 'empty':
        return '';
      case 'decl': {
        const d = this.localDecl(s);
        return d ? this.mark(s) + d : '';
      }
      case 'expr':
        return this.mark(s) + this.expr(s.e, true).c + ';';
      case 'if':
        return `${this.mark(s)}if (${this.cond(s.cond)}) ${this.sub(s.then)}${s.els ? ` else ${this.sub(s.els)}` : ''}`;
      case 'while':
        return `${this.mark(s)}while (${this.cond(s.cond)}) {if(($.now+=4)>=$.lim)yield 0;${this.sub(s.body)}}`;
      case 'do':
        return `${this.mark(s)}do {if(($.now+=4)>=$.lim)yield 0;${this.sub(s.body)}} while (${this.cond(s.cond)});`;
      case 'for': {
        this.scopes.push(new Map());
        let init = '';
        if (s.init?.k === 'decl') {
          if (s.init.spec.isStatic) throw this.err('static is not allowed here', s.init);
          init = this.localDecl(s.init).replace(/;$/, '');
        } else if (s.init) init = this.expr(s.init.e, true).c;
        const cond = s.cond ? this.cond(s.cond) : '';
        const step = s.step ? this.expr(s.step, true).c : '';
        const body = this.sub(s.body);
        this.scopes.pop();
        return `${this.mark(s)}for (${init}; ${cond}; ${step}) {if(($.now+=4)>=$.lim)yield 0;${body}}`;
      }
      case 'switch': {
        const e = this.expr(s.e);
        if (!isInt(e.t)) throw this.err(`switch quantity is not an integer (it's ${typeName(e.t)})`, s.e);
        const seen = new Set();
        this.scopes.push(new Map());
        const cases = s.cases.map((c) => {
          let label = 'default:';
          if (c.v) {
            const v = this.constValue(c.v);
            if (v === undefined) throw this.err('case label does not reduce to an integer constant', c.v);
            if (seen.has(v)) throw this.err(`duplicate case value ${v}`, c);
            seen.add(v);
            label = `case ${v}:`;
          }
          return `${label}\n${c.body.map((b) => this.stmt(b)).join('\n')}`;
        });
        this.scopes.pop();
        return `${this.mark(s)}switch (+(${e.c})) {\n${cases.join('\n')}\n}`;
      }
      case 'break':
        return 'break;';
      case 'continue':
        return 'continue;';
      case 'return': {
        const ret = this.fn.ret;
        if (!s.e) {
          if (ret.k !== 'void') throw this.err(`return-statement with no value, in function returning '${typeName(ret)}'`, s);
          return `${this.mark(s)}return;`;
        }
        const v = this.expr(s.e);
        if (ret.k === 'void') {
          if (v.t.k !== 'void') throw this.err(`return-statement with a value, in function returning 'void'`, s);
          return `${this.mark(s)}${v.c};return;`;
        }
        return `${this.mark(s)}return ${this.convert(v, ret, s.e)};`;
      }
    }
    throw this.err(`unexpected ${s.k}`, s);
  }

  // ---------- constants

  constValue(e) {
    switch (e.k) {
      case 'num': return e.v;
      case 'char': return e.v;
      case 'bool': return e.v ? 1 : 0;
      case 'id': {
        const s = this.lookup(e.name);
        if (s) return s.constVal;
        if (consts[e.name]) return consts[e.name][0];
        if (/^B[01]{1,8}$/.test(e.name)) return parseInt(e.name.slice(1), 2);
        return undefined;
      }
      case 'un': {
        const a = this.constValue(e.a);
        if (a === undefined) return undefined;
        return e.op === '-' ? -a : e.op === '+' ? a : e.op === '~' ? ~a : e.op === '!' ? +!a : undefined;
      }
      case 'bin': {
        const a = this.constValue(e.a);
        const b = this.constValue(e.b);
        if (a === undefined || b === undefined) return undefined;
        const ia = Number.isInteger(a) && Number.isInteger(b);
        switch (e.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return b === 0 ? undefined : ia ? Math.trunc(a / b) : a / b;
          case '%': return b === 0 ? undefined : a % b;
          case '<<': return a << b;
          case '>>': return a >> b;
          case '&': return a & b;
          case '|': return a | b;
          case '^': return a ^ b;
          case '==': return +(a === b);
          case '!=': return +(a !== b);
          case '<': return +(a < b);
          case '>': return +(a > b);
          case '<=': return +(a <= b);
          case '>=': return +(a >= b);
          case '&&': return +(a && b);
          case '||': return +(a || b);
        }
        return undefined;
      }
      case 'cast': {
        const a = this.constValue(e.a);
        return a === undefined ? undefined : isInt(e.t) ? Math.trunc(a) : a;
      }
      case 'cond': {
        const c = this.constValue(e.c);
        if (c === undefined) return undefined;
        return this.constValue(c ? e.a : e.b);
      }
      case 'sizeof':
        try {
          return this.sizeOf(e);
        } catch {
          return undefined;
        }
    }
    return undefined;
  }

  constInt(e, what) {
    const v = this.constValue(e);
    if (v === undefined || !Number.isFinite(v)) throw this.err(`${what} must be a constant (use a number, a #define or a const int)`, e);
    return Math.trunc(v);
  }

  sizeOf(e) {
    const t = e.t ?? this.typeOf(e.a);
    if (isObj(t)) return 8;
    const n = t.dims.reduce((a, b) => a * (b ?? 1), 1);
    return n * (SIZE[t.k] ?? 2);
  }

  /** Type of an expression without keeping its code. */
  typeOf(e) {
    const tc = this.tempCount;
    const r = this.expr(e);
    this.tempCount = tc;
    return r.t;
  }

  // ---------- conversions

  convert(r, to, node) {
    const from = r.t;
    const c = r.c;
    // fold conversions of plain integer literals: (13&255) → 13
    if (/^\(?-?\d+\)?$/.test(c) && from.k in INT_RANGE && !from.dims.length && to.k in INT_RANGE && !to.dims.length && to.k !== 'bool') {
      const v = Number(c.replace(/[()]/g, ''));
      const w = Number(new Function(`return ${wrapInt(String(v), to.k)}`)());
      return w < 0 ? `(${w})` : String(w);
    }
    if (to.dims.length || from.dims.length) {
      if (to.dims.length && from.dims.length && to.k === from.k && to.dims.length === from.dims.length) return c;
      if (to.k === 'cstr' && !to.dims.length && isCharArr(from)) return `$.str(${c})`;
      if (to.k === 'String' && !to.dims.length && isCharArr(from)) return `$.str(${c})`;
      if (to.k === 'bool' && !to.dims.length) return 'true';
      throw this.err(`cannot convert '${typeName(from)}' to '${typeName(to)}'`, node);
    }
    if (from.k === to.k) return c;
    if (to.k === 'void') return c;
    if (from.k === 'void') throw this.err('void value not ignored as it ought to be', node);
    if (isObj(to) || isObj(from)) throw this.err(`cannot convert '${typeName(from)}' to '${typeName(to)}'`, node);
    if (to.k === 'bool') {
      if (isStr(from)) throw this.err(`cannot convert '${typeName(from)}' to 'bool'`, node);
      return `!!(${c})`;
    }
    if (to.k in INT_RANGE) {
      if (from.k === 'bool') return `(+${c})`;
      if (from.k in INT_RANGE) {
        const [a, b] = INT_RANGE[from.k];
        const [x, y] = INT_RANGE[to.k];
        if (a >= x && b <= y) return c;
        return wrapInt(c, to.k);
      }
      if (from.k === 'f') return wrapInt(c, to.k);
      throw this.err(`cannot convert '${typeName(from)}' to '${typeName(to)}'${from.k === 'String' ? ' (use .toInt())' : ''}`, node);
    }
    if (to.k === 'f') {
      if (from.k === 'bool') return `(+${c})`;
      if (from.k in INT_RANGE) return from.k === 'i32' || from.k === 'u32' ? `Math.fround(${c})` : c;
      throw this.err(`cannot convert '${typeName(from)}' to 'float'${from.k === 'String' ? ' (use .toFloat())' : ''}`, node);
    }
    if (to.k === 'String') {
      if (from.k === 'cstr') return c;
      return `$.fmt(${c}, '${this.tag(from)}')`;
    }
    if (to.k === 'cstr') {
      if (from.k === 'String') return c;
      if (from.k in INT_RANGE && r.zero) return '""';
      throw this.err(`cannot convert '${typeName(from)}' to 'const char*'`, node);
    }
    throw this.err(`cannot convert '${typeName(from)}' to '${typeName(to)}'`, node);
  }

  /** How print() should show a value of this type. */
  tag(t) {
    if (isCharArr(t)) return 'a';
    if (t.dims.length) return 'x';
    if (t.k === 'char') return 'c';
    if (t.k === 'f') return 'f';
    if (t.k === 'bool') return 'b';
    if (t.k === 'String' || t.k === 'cstr') return 's';
    return 'i';
  }

  // ---------- expressions

  /** Returns { c: JS code, t: type }. stmt = value unused (allows simpler code). */
  expr(e, stmt = false) {
    switch (e.k) {
      case 'num': {
        if (e.float) return { c: String(e.v), t: T('f') };
        const v = e.v;
        const u = e.suf.includes('u');
        const l = e.suf.includes('l');
        let k;
        if (wide && !u && v <= 2147483647) k = 'i32';
        else if (wide && v <= 4294967295) k = 'u32';
        else if (!l && !u && v <= 32767) k = 'i16';
        else if (!l && (u || e.hex) && v <= 65535) k = 'u16';
        else if (!u && v <= 2147483647) k = 'i32';
        else k = 'u32';
        if (v > 4294967295) throw this.err('integer constant is too large', e);
        return { c: String(v), t: T(k), zero: v === 0 };
      }
      case 'char':
        return { c: String(e.v), t: T('char') };
      case 'bool':
        return { c: String(e.v), t: T('bool') };
      case 'str':
        return { c: JSON.stringify(e.v), t: T('cstr') };
      case 'id':
        return this.ident(e);
      case 'assign':
        return this.assign(e);
      case 'pre':
      case 'post':
        return this.incdec(e, stmt);
      case 'comma': {
        const a = this.expr(e.a, true);
        const b = this.expr(e.b, stmt);
        return { c: `(${a.c}, ${b.c})`, t: b.t };
      }
      case 'cond': {
        const c = this.cond(e.c);
        const a = this.expr(e.a);
        const b = this.expr(e.b);
        let t;
        if (isStr(a.t) || isStr(b.t)) t = a.t.k === 'String' || b.t.k === 'String' ? T('String') : T('cstr');
        else if (isNum(a.t) && isNum(b.t)) t = a.t.k === b.t.k ? a.t : T(this.common(a.t, b.t));
        else if (a.t.k === 'void' && b.t.k === 'void') t = a.t;
        else if (a.t.k === b.t.k && a.t.dims.length === b.t.dims.length) t = a.t;
        else throw this.err(`operands to ?: have different types '${typeName(a.t)}' and '${typeName(b.t)}'`, e);
        return { c: `(${c} ? ${this.convert(a, t, e.a)} : ${this.convert(b, t, e.b)})`, t };
      }
      case 'bin':
        return this.binary(e.op, this.expr(e.a), this.expr(e.b), e);
      case 'un': {
        const a = this.expr(e.a);
        if (e.op === '!') {
          if (isObj(a.t) || isStr(a.t) && a.t.k === 'String') throw this.err(`no match for 'operator!' on '${typeName(a.t)}'`, e);
          return { c: `!(${a.c})`, t: T('bool') };
        }
        this.needNum(a, e, e.op);
        const p = promote(a.t.k);
        const ac = this.convert(a, T(p), e);
        if (e.op === '-') return { c: p === 'f' ? `(-${ac})` : wrapInt(`-${ac}`, p), t: T(p) };
        if (e.op === '+') return { c: ac, t: T(p) };
        if (p === 'f') throw this.err(`wrong type argument to bit-complement (it's a float)`, e);
        return { c: wrapInt(`~${ac}`, p), t: T(p) };
      }
      case 'cast':
        return this.castTo(this.expr(e.a), e.t, e);
      case 'fcast':
        return this.fcast(e);
      case 'sizeof':
        return { c: String(this.sizeOf(e)), t: T('u16') };
      case 'index':
        return this.index(e);
      case 'member':
        throw this.err(`'${e.name}' — use ${e.name}() to call a function; structs aren't supported in the simulator`, e);
      case 'call':
        return this.call(e, stmt);
    }
    throw this.err(`unsupported expression`, e);
  }

  needNum(r, node, op) {
    if (!isNum(r.t)) {
      const what = r.t.dims.length ? 'an array' : typeName(r.t);
      throw this.err(`invalid operand to '${op}' (${what})${r.t.k === 'String' ? ' — String only supports +, ==, !=, <, >' : ''}`, node);
    }
  }

  castTo(r, t, node) {
    if (t.k === 'void') return { c: r.c, t };
    if (isNum(r.t) && isNum(t)) return { c: this.convert(r, t, node), t };
    if (t.k === 'String' || t.k === 'cstr') return { c: this.convert(r, t, node), t };
    throw this.err(`invalid cast from '${typeName(r.t)}' to '${typeName(t)}'`, node);
  }

  fcast(e) {
    const k = e.type;
    if (k === 'String') {
      if (e.args.length === 0) return { c: '""', t: T('String') };
      const a = this.expr(e.args[0]);
      if (e.args.length > 2) throw this.err('too many arguments to String()', e);
      const extra = e.args[1] ? this.convert(this.expr(e.args[1]), T('i16'), e.args[1]) : null;
      if (isStr(a.t)) return { c: a.c, t: T('String') };
      if (isCharArr(a.t)) return { c: `$.str(${a.c})`, t: T('String') };
      if (!isNum(a.t)) throw this.err(`no matching String constructor for '${typeName(a.t)}'`, e);
      return { c: `$.fmt(${a.c}, '${this.tag(a.t)}'${extra ? ', ' + extra : ''})`, t: T('String') };
    }
    if (this.classes.has(k)) throw this.err(`create a ${k} as a variable: "${k} name(...);"`, e);
    if (e.args.length !== 1) throw this.err(`${k}() takes one value`, e);
    const spec = new Parser([{ t: 'id', v: k, line: e.line, col: e.col }], this.classes).declSpec();
    return this.castTo(this.expr(e.args[0]), spec.t, e);
  }

  ident(e) {
    const s = this.lookup(e.name);
    if (s) {
      if (s.constVal !== undefined && isInt(s.t)) return { c: s.constVal < 0 ? `(${s.constVal})` : String(s.constVal), t: s.t, zero: s.constVal === 0 };
      return { c: s.js, t: s.t };
    }
    if (consts[e.name]) {
      const [v, k] = consts[e.name];
      return { c: v < 0 ? `(${v})` : String(v), t: T(k), zero: v === 0 };
    }
    if (FLOAT_CONSTS[e.name]) return { c: FLOAT_CONSTS[e.name], t: T('f') };
    if (/^B[01]{1,8}$/.test(e.name)) return { c: String(parseInt(e.name.slice(1), 2)), t: T('i16') };
    if (e.name === 'Serial') return { c: 'true', t: T('bool') };
    if (this.funcs.has(e.name)) throw this.err(`'${e.name}' is a function — call it with ${e.name}()`, e);
    if (BUILTINS[e.name]) throw this.err(`'${e.name}' is a function — call it with ${e.name}(...)`, e);
    if (CLASS_HEADER[e.name]) throw this.err(`'${e.name}' was not declared — add #include <${CLASS_HEADER[e.name]}> at the top`, e);
    throw this.err(`'${e.name}' was not declared in this scope`, e);
  }

  common(a, b) {
    const p = promote(a.k);
    const q = promote(b.k);
    if (p === 'f' || q === 'f') return 'f';
    return RANK[p] >= RANK[q] ? p : q;
  }

  /** Converts any value to text for String concatenation. */
  strOf(r, node) {
    if (r.t.k === 'String' || r.t.k === 'cstr') return r.c;
    if (isCharArr(r.t)) return `$.str(${r.c})`;
    if (isNum(r.t)) return `$.fmt(${r.c}, '${this.tag(r.t)}')`;
    throw this.err(`cannot add '${typeName(r.t)}' to a String`, node);
  }

  binary(op, A, B, node) {
    const sa = A.t.k === 'String' || A.t.k === 'cstr' || isCharArr(A.t);
    const sb = B.t.k === 'String' || B.t.k === 'cstr' || isCharArr(B.t);
    if (sa || sb) {
      const anyString = A.t.k === 'String' || B.t.k === 'String';
      if (op === '+') {
        if (!anyString) {
          if (sa && sb) throw this.err(`invalid operands to '+': two text strings can't be added in C++ — use String("...") + "..."`, node);
          throw this.err(`'"text" + number' doesn't join text in C++ — use String("text") + number`, node);
        }
        return { c: `(${this.strOf(A, node)} + ${this.strOf(B, node)})`, t: T('String') };
      }
      if (['==', '!=', '<', '>', '<=', '>='].includes(op)) {
        if (sa && sb) {
          if (!anyString && op !== '==' && op !== '!=') throw this.err('comparing char* pointers — use strcmp() or String', node);
          if (!anyString && !isCharArr(A.t) && !isCharArr(B.t)) throw this.err('comparing two char* pointers compares addresses — use strcmp() or String', node);
          const jsop = op === '==' ? '===' : op === '!=' ? '!==' : op;
          return { c: `(${this.strOf(A, node)} ${jsop} ${this.strOf(B, node)})`, t: T('bool') };
        }
      }
      if (op === '&&' || op === '||') {
        return { c: `(!!(${A.c}) ${op} !!(${B.c}))`, t: T('bool') };
      }
      throw this.err(`invalid operands of types '${typeName(A.t)}' and '${typeName(B.t)}' to binary '${op}'`, node);
    }
    if (op === '&&' || op === '||') {
      for (const r of [A, B]) if (isObj(r.t) || r.t.k === 'void' || r.t.dims.length) throw this.err(`invalid operand to '${op}'`, node);
      return { c: `(!!(${A.c}) ${op} !!(${B.c}))`, t: T('bool') };
    }
    this.needNum(A, node, op);
    this.needNum(B, node, op);
    if (op === '<<' || op === '>>') {
      const p = promote(A.t.k);
      if (p === 'f' || B.t.k === 'f') throw this.err(`invalid operands of type float to '${op}'`, node);
      const a = this.convert(A, T(p), node);
      const b = this.convert(B, T(promote(B.t.k)), node);
      if (op === '>>') return { c: p === 'u16' || p === 'u32' ? `(${a}>>>${b})` : `(${a}>>${b})`, t: T(p) };
      return { c: wrapInt(`${a}<<${b}`, p), t: T(p) };
    }
    const k = this.common(A.t, B.t);
    const a = this.convert(A, T(k), node);
    const b = this.convert(B, T(k), node);
    switch (op) {
      case '+':
      case '-':
        return { c: k === 'f' ? `(${a}${op}${b})` : wrapInt(`${a}${op}${b}`, k), t: T(k) };
      case '*':
        if (k === 'f') return { c: `(${a}*${b})`, t: T(k) };
        return { c: k === 'i32' || k === 'u32' ? wrapInt(`Math.imul(${a},${b})`, k) : wrapInt(`${a}*${b}`, k), t: T(k) };
      case '/':
        if (k === 'f') return { c: `(${a}/${b})`, t: T(k) };
        if (B.zero) throw this.err('division by zero', node);
        return { c: wrapInt(`${a}/${b}`, k), t: T(k) };
      case '%':
        if (k === 'f') throw this.err(`invalid operands of type float to binary '%' — use fmod()`, node);
        if (B.zero) throw this.err('division by zero', node);
        return { c: wrapInt(`${a}%${b}`, k), t: T(k) };
      case '&':
      case '|':
      case '^':
        if (k === 'f') throw this.err(`invalid operands of type float to binary '${op}'`, node);
        return { c: wrapInt(`${a}${op}${b}`, k), t: T(k) };
      case '==':
      case '!=':
      case '<':
      case '>':
      case '<=':
      case '>=': {
        const jsop = op === '==' ? '===' : op === '!=' ? '!==' : op;
        return { c: `(${a}${jsop}${b})`, t: T('bool') };
      }
    }
    throw this.err(`unknown operator ${op}`, node);
  }

  // ---------- lvalues

  /** { pre: setup code (temps), get, set(v), t } */
  lvalue(e) {
    if (e.k === 'id') {
      const s = this.lookup(e.name);
      if (!s) this.ident(e); // throws a helpful error
      if (!s) throw this.err(`'${e.name}' is not a variable`, e);
      if (s.isConst) throw this.err(`assignment of read-only variable '${e.name}'`, e);
      if (s.t.dims.length) throw this.err(`invalid array assignment to '${e.name}'`, e);
      if (isObj(s.t)) throw this.err(`library objects can't be assigned`, e);
      return { pre: '', get: s.js, set: (v) => `${s.js} = ${v}`, t: s.t };
    }
    if (e.k === 'index') {
      const base = e.a;
      const bt = this.typeOf(base);
      if (bt.k === 'String' && !bt.dims.length) {
        const lv = this.lvalue(base);
        const i = this.convert(this.expr(e.i), T('i16'), e.i);
        return { pre: lv.pre, get: `$.charAt(${lv.get}, ${i})`, set: (v) => lv.set(`$.setCharAt(${lv.get}, ${i}, ${v})`), t: T('char') };
      }
      const b = this.expr(base);
      if (!b.t.dims.length) throw this.err(`'${typeName(b.t)}' cannot be indexed`, e);
      if (this.isConstArray(base)) throw this.err('assignment of read-only array element', e);
      const i = this.expr(e.i);
      if (!isInt(i.t)) throw this.err('array subscript is not an integer', e.i);
      const t = T(b.t.k, b.t.dims.slice(1));
      if (t.dims.length) throw this.err('invalid array assignment', e);
      if (isPure(base) && isPure(e.i)) return { pre: '', get: `${b.c}[${i.c}]`, set: (v) => `${b.c}[${i.c}] = ${v}`, t };
      const tb = this.temp();
      const ti = this.temp();
      return { pre: `${tb} = ${b.c}, ${ti} = ${i.c}, `, get: `${tb}[${ti}]`, set: (v) => `${tb}[${ti}] = ${v}`, t };
    }
    throw this.err('lvalue required as left operand of assignment', e);
  }

  isConstArray(e) {
    let x = e;
    while (x.k === 'index') x = x.a;
    return x.k === 'id' && !!this.lookup(x.name)?.isConst;
  }

  assign(e) {
    const lv = this.lvalue(e.a);
    const rhs = this.expr(e.b);
    let v;
    if (e.op === '=') v = this.convert(rhs, lv.t, e.b);
    else {
      const op = e.op.slice(0, -1);
      if (lv.t.k === 'String') {
        if (op !== '+') throw this.err(`String only supports += (not ${e.op})`, e);
        v = `${lv.get} + ${this.strOf(rhs, e.b)}`;
      } else {
        const r = this.binary(op, { c: lv.get, t: lv.t }, rhs, e);
        v = this.convert(r, lv.t, e);
      }
    }
    return { c: lv.pre ? `(${lv.pre}${lv.set(v)})` : `(${lv.set(v)})`, t: lv.t };
  }

  incdec(e, stmt) {
    const lv = this.lvalue(e.a);
    if (!isNum(lv.t) || lv.t.k === 'bool') throw this.err(`invalid operand to '${e.op}' (${typeName(lv.t)})`, e);
    const op = e.op[0];
    const p = promote(lv.t.k);
    const next = (x) => this.convert({ c: p === 'f' ? `(${x}${op}1)` : wrapInt(`${x}${op}1`, p), t: T(p) }, lv.t, e);
    if (stmt || e.k === 'pre') return { c: `(${lv.pre}${lv.set(next(lv.get))})`, t: lv.t };
    const t = this.temp();
    return { c: `(${lv.pre}${t} = ${lv.get}, ${lv.set(next(t))}, ${t})`, t: lv.t };
  }

  index(e) {
    const b = this.expr(e.a);
    const i = this.expr(e.i);
    if (!isInt(i.t)) throw this.err('array subscript is not an integer', e.i);
    if ((b.t.k === 'String' || b.t.k === 'cstr') && !b.t.dims.length) return { c: `$.charAt(${b.c}, ${i.c})`, t: T('char') };
    if (!b.t.dims.length) throw this.err(`subscripted value is neither array nor String (it's ${typeName(b.t)})`, e);
    const t = T(b.t.k, b.t.dims.slice(1));
    // reading past the end gives 0 instead of crashing (real hardware would read garbage)
    if (!t.dims.length) return { c: `(${b.c}[${i.c}] ?? ${t.k === 'String' || t.k === 'cstr' ? '""' : '0'})`, t };
    return { c: `${b.c}[${i.c}]`, t };
  }

  // ---------- calls

  /** Converts call arguments to the declared kinds ('u8', 'i16?', 'arr', 'any'). */
  libArgs(args, kinds, what, node) {
    const required = kinds.filter((k) => !k.endsWith('?')).length;
    if (args.length < required) throw this.err(`too few arguments to ${what} (needs ${required})`, node);
    if (args.length > kinds.length) throw this.err(`too many arguments to ${what} (takes ${kinds.length})`, node);
    return args.map((a, i) => {
      const k = kinds[i].replace('?', '');
      const r = this.expr(a);
      if (k === 'arr') {
        if (!r.t.dims.length) throw this.err(`${what} expects an array`, a);
        return r.c;
      }
      if (k === 'any') return r.c;
      return this.convert(r, T(k), a);
    });
  }

  printArgs(args, what, node, allowEmpty) {
    if (!args.length) {
      if (allowEmpty) return '';
      throw this.err(`${what} needs a value to print`, node);
    }
    if (args.length > 2) throw this.err(`too many arguments to ${what}`, node);
    const v = this.expr(args[0]);
    const tag = this.tag(v.t);
    if (tag === 'x' || isObj(v.t) || v.t.k === 'void') throw this.err(`${what} can't print a '${typeName(v.t)}'`, args[0]);
    let s = `${v.c}, '${tag}'`;
    if (args[1]) s += `, ${this.convert(this.expr(args[1]), T('i16'), args[1])}`;
    return s;
  }

  methodCall(objCode, meta, name, args, what, node) {
    const m = meta[name];
    if (!m) throw this.err(`'${what}' has no member named '${name}'`, node);
    let a;
    if (m.print) a = this.printArgs(args, `${what}.${name}()`, node, name === 'println');
    else a = this.libArgs(args, m.args, `${what}.${name}()`, node).join(', ');
    const call = `${objCode}.${name}(${a})`;
    return { c: m.gen ? `(yield* ${call})` : call, t: T(m.ret) };
  }

  call(e, stmt) {
    const f = e.f;
    if (f.k === 'member') return this.memberCall(f, e.args, e, stmt);
    if (f.k !== 'id') throw this.err('expression cannot be used as a function', e);
    const name = f.name;
    const uf = this.funcs.get(name);
    if (uf) {
      if (!uf.defined) throw this.err(`'${name}()' is declared but never defined`, e);
      const ps = uf.params;
      if (e.args.length > ps.length) throw this.err(`too many arguments to function '${name}'`, e);
      const args = ps.map((p, i) => {
        if (i < e.args.length) return this.convert(this.expr(e.args[i]), p.t, e.args[i]);
        if (!p.def) throw this.err(`too few arguments to function '${name}'`, e);
        return this.convert(this.expr(p.def), p.t, e);
      });
      return { c: `(yield* ${uf.js}(${args.join(', ')}))`, t: uf.ret };
    }
    const b = BUILTINS[name];
    if (b) return b(this, e.args, e, stmt);
    if (this.lookup(name)) throw this.err(`'${name}' cannot be used as a function`, e);
    throw this.err(`'${name}' was not declared in this scope`, e);
  }

  memberCall(f, args, node, stmt) {
    const o = f.obj;
    if (o.k === 'id' && !this.lookup(o.name)) {
      if (o.name === 'Serial') {
        this.usesSerial = true;
        return this.methodCall('$.Serial', SERIAL_META, f.name, args, 'Serial', f);
      }
      if (o.name === 'Wire') {
        if (!this.includes.has('Wire.h') && !this.includes.has('LiquidCrystal_I2C.h')) throw this.err(`'Wire' was not declared — add #include <Wire.h>`, o);
        return this.methodCall('$.Wire', WIRE_META, f.name, args, 'Wire', f);
      }
    }
    const r = this.expr(o);
    if (isObj(r.t)) {
      const cls = r.t.k.slice(4);
      return this.methodCall(r.c, LIB_META[cls].methods, f.name, args, cls, f);
    }
    if (r.t.k === 'String' && !r.t.dims.length) return this.stringMethod(o, r, f.name, args, f, stmt);
    if (r.t.k === 'cstr' && !r.t.dims.length && f.name === 'length') return { c: `${r.c}.length`, t: T('u16') };
    throw this.err(`request for member '${f.name}' in something that is not an object (${typeName(r.t)})`, f);
  }

  stringMethod(objNode, r, name, args, node) {
    const s = r.c;
    const A = (i, k) => this.convert(this.expr(args[i]), T(k), args[i]);
    const str = (i) => {
      const x = this.expr(args[i]);
      if (x.t.k === 'char') return `String.fromCharCode(${x.c}&255)`;
      return this.strOf(x, args[i]);
    };
    const need = (min, max = min) => {
      if (args.length < min || args.length > max) throw this.err(`String.${name}() takes ${min === max ? min : `${min}–${max}`} argument${max === 1 ? '' : 's'}`, node);
    };
    const mutate = (fn) => {
      const lv = this.lvalue(objNode);
      return { c: `(${lv.pre}${lv.set(fn(lv.get))}, undefined)`, t: T('void') };
    };
    switch (name) {
      case 'length': need(0); return { c: `${s}.length`, t: T('u16') };
      case 'charAt': need(1); return { c: `$.charAt(${s}, ${A(0, 'i16')})`, t: T('char') };
      case 'indexOf': need(1, 2); return { c: `${s}.indexOf(${str(0)}${args[1] ? ', ' + A(1, 'i16') : ''})`, t: T('i16') };
      case 'lastIndexOf': need(1, 2); return { c: `${s}.lastIndexOf(${str(0)}${args[1] ? ', ' + A(1, 'i16') : ''})`, t: T('i16') };
      case 'substring': need(1, 2); return { c: `$.substring(${s}, ${A(0, 'i16')}${args[1] ? ', ' + A(1, 'i16') : ''})`, t: T('String') };
      case 'toInt': need(0); return { c: `$.toInt(${s})`, t: T('i32') };
      case 'toFloat':
      case 'toDouble': need(0); return { c: `$.toFloat(${s})`, t: T('f') };
      case 'equals': need(1); return { c: `(${s} === ${str(0)})`, t: T('bool') };
      case 'equalsIgnoreCase': need(1); return { c: `(${s}.toLowerCase() === ${str(0)}.toLowerCase())`, t: T('bool') };
      case 'startsWith': need(1, 2); return { c: `${s}.startsWith(${str(0)}${args[1] ? ', ' + A(1, 'i16') : ''})`, t: T('bool') };
      case 'endsWith': need(1); return { c: `${s}.endsWith(${str(0)})`, t: T('bool') };
      case 'compareTo': need(1); return { c: `$.compare(${s}, ${str(0)})`, t: T('i16') };
      case 'c_str': need(0); return { c: s, t: T('cstr') };
      case 'isEmpty': need(0); return { c: `(${s}.length === 0)`, t: T('bool') };
      case 'reserve': return { c: 'undefined', t: T('void') };
      case 'toUpperCase': need(0); return mutate((g) => `${g}.toUpperCase()`);
      case 'toLowerCase': need(0); return mutate((g) => `${g}.toLowerCase()`);
      case 'trim': need(0); return mutate((g) => `${g}.trim()`);
      case 'concat': need(1); return mutate((g) => `${g} + ${str(0)}`);
      case 'replace': need(2); return mutate((g) => `${g}.split(${str(0)}).join(${str(1)})`);
      case 'remove': need(1, 2); return mutate((g) => `$.remove(${g}, ${A(0, 'i16')}${args[1] ? ', ' + A(1, 'i16') : ''})`);
      case 'setCharAt': need(2); return mutate((g) => `$.setCharAt(${g}, ${A(0, 'i16')}, ${A(1, 'char')})`);
    }
    throw this.err(`'String' has no member named '${name}'`, node);
  }
}

// ---------------------------------------------------------------- built-in functions

/** Simple built-in: arg kinds, return kind, JS call (with optional cost). */
function fn(js, ret, kinds, opts = {}) {
  return (g, args, node) => {
    const a = g.libArgs(args, kinds, `${node.f.name}()`, node);
    const call = `${js}(${a.join(', ')})`;
    return { c: opts.gen ? `(yield* ${call})` : call, t: T(ret) };
  };
}

function numArgs(g, args, node, n) {
  if (args.length !== n) throw g.err(`${node.f.name}() takes ${n} argument${n > 1 ? 's' : ''}`, node);
  return args.map((a) => {
    const r = g.expr(a);
    g.needNum(r, a, node.f.name + '()');
    return r;
  });
}

/** min/max/constrain/abs keep the type of their arguments (they're macros on the Uno). */
function generic(jsFn, n) {
  return (g, args, node) => {
    const rs = numArgs(g, args, node, n);
    let k = promote(rs[0].t.k);
    for (const r of rs.slice(1)) k = g.common({ k }, r.t);
    const conv = rs.map((r, i) => g.convert(r, T(k), args[i]));
    return { c: `${jsFn}(${conv.join(', ')})`, t: T(k) };
  };
}

function math(jsFn, n = 1) {
  return (g, args, node) => {
    const rs = numArgs(g, args, node, n);
    return { c: `Math.fround(${jsFn}(${rs.map((r, i) => g.convert(r, T('f'), args[i])).join(', ')}))`, t: T('f') };
  };
}

function charTest(re) {
  return (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `$.ctest(${re}, ${r.c})`, t: T('bool') };
  };
}

/** bitSet(x, n) style macros that modify their first argument. */
function bitMacro(make) {
  return (g, args, node) => {
    if (args.length !== make.length - 1) throw g.err(`${node.f.name}() takes ${make.length - 1} arguments`, node);
    const lv = g.lvalue(args[0]);
    if (!isInt(lv.t)) throw g.err(`${node.f.name}() needs an integer variable`, args[0]);
    const rest = args.slice(1).map((a) => g.convert(g.expr(a), T('i32'), a));
    const v = g.convert({ c: make(lv.get, ...rest), t: T('i32') }, lv.t, node);
    return { c: `(${lv.pre}${lv.set(v)})`, t: lv.t };
  };
}

function strArg(g, a) {
  const r = g.expr(a);
  if (isStr(r.t)) return r.c;
  if (isCharArr(r.t)) return `$.str(${r.c})`;
  throw g.err(`expected text (char array or string), got '${typeName(r.t)}'`, a);
}

function charArrArg(g, a, what) {
  const r = g.expr(a);
  if (!isCharArr(r.t)) throw g.err(`${what} needs a char array to write into`, a);
  return r.c;
}

const BUILTINS = {
  pinMode: fn('$.pinMode', 'void', ['u8', 'u8']),
  digitalWrite: fn('$.digitalWrite', 'void', ['u8', 'u8']),
  digitalRead: fn('$.digitalRead', 'i16', ['u8']),
  analogRead: fn('$.analogRead', 'i16', ['u8']),
  analogWrite: fn('$.analogWrite', 'void', ['u8', 'i16']),
  analogReference: fn('$.nop', 'void', ['u8']),
  analogReadResolution: fn('$.analogReadResolution', 'void', ['u8']),
  ledcAttach: fn('$.ledcAttach', 'bool', ['u8', 'u32', 'u8']),
  ledcSetup: fn('$.ledcSetup', 'u32', ['u8', 'u32', 'u8']),
  ledcAttachPin: fn('$.ledcAttachPin', 'void', ['u8', 'u8']),
  ledcWrite: fn('$.ledcWrite', 'void', ['u8', 'u32']),
  delay: fn('$.delay', 'void', ['u32'], { gen: true }),
  delayMicroseconds: fn('$.delayMicroseconds', 'void', ['u16'], { gen: true }),
  millis: fn('$.millis', 'u32', []),
  micros: fn('$.micros', 'u32', []),
  tone: fn('$.tone', 'void', ['u8', 'u16', 'u32?']),
  noTone: fn('$.noTone', 'void', ['u8']),
  pulseIn: fn('$.pulseIn', 'u32', ['u8', 'u8', 'u32?'], { gen: true }),
  pulseInLong: fn('$.pulseIn', 'u32', ['u8', 'u8', 'u32?'], { gen: true }),
  shiftOut: fn('$.shiftOut', 'void', ['u8', 'u8', 'u8', 'u8']),
  map: fn('$.map', 'i32', ['i32', 'i32', 'i32', 'i32', 'i32']),
  random: fn('$.random', 'i32', ['i32', 'i32?']),
  randomSeed: fn('$.nop', 'void', ['u32']),
  min: generic('Math.min', 2),
  max: generic('Math.max', 2),
  constrain: generic('$.constrain', 3),
  abs: generic('Math.abs', 1),
  sq: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    const k = promote(r.t.k);
    const a = g.convert(r, T(k), node);
    if (k === 'f') return { c: `(${a}*${a})`, t: T(k) };
    return { c: k === 'i32' || k === 'u32' ? wrapInt(`Math.imul(${a},${a})`, k) : wrapInt(`${a}*${a}`, k), t: T(k) };
  },
  sqrt: math('Math.sqrt'),
  pow: math('Math.pow', 2),
  sin: math('Math.sin'),
  cos: math('Math.cos'),
  tan: math('Math.tan'),
  asin: math('Math.asin'),
  acos: math('Math.acos'),
  atan: math('Math.atan'),
  atan2: math('Math.atan2', 2),
  exp: math('Math.exp'),
  log: math('Math.log'),
  log10: math('Math.log10'),
  fabs: math('Math.abs'),
  floor: math('Math.floor'),
  ceil: math('Math.ceil'),
  fmod: math('$.fmod', 2),
  hypot: math('Math.hypot', 2),
  trunc: math('Math.trunc'),
  round: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `$.round(${g.convert(r, T('f'), node)})`, t: T('i32') };
  },
  isnan: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `Number.isNaN(${r.c})`, t: T('bool') };
  },
  isinf: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `$.isinf(${r.c})`, t: T('bool') };
  },
  bitRead: (g, args, node) => {
    const [x, n] = numArgs(g, args, node, 2);
    return { c: `((${g.convert(x, T('u32'), node)}>>>${n.c})&1)`, t: T('i16') };
  },
  bit: (g, args, node) => {
    const [n] = numArgs(g, args, node, 1);
    return { c: `((1<<${n.c})>>>0)`, t: T('u32') };
  },
  highByte: (g, args, node) => {
    const [x] = numArgs(g, args, node, 1);
    return { c: `((${x.c}>>8)&255)`, t: T('u8') };
  },
  lowByte: (g, args, node) => {
    const [x] = numArgs(g, args, node, 1);
    return { c: `(${x.c}&255)`, t: T('u8') };
  },
  makeWord: (g, args, node) => {
    const [h, l] = numArgs(g, args, node, 2);
    return { c: `(((${h.c}&255)<<8)|(${l.c}&255))`, t: T('u16') };
  },
  bitSet: bitMacro((x, n) => `(${x}|(1<<${n}))`),
  bitClear: bitMacro((x, n) => `(${x}&~(1<<${n}))`),
  bitWrite: bitMacro((x, n, b) => `(${b}?(${x}|(1<<${n})):(${x}&~(1<<${n})))`),
  attachInterrupt: (g, args, node) => {
    if (args.length !== 3) throw g.err('attachInterrupt(interrupt, function, mode) takes 3 arguments', node);
    const n = g.convert(g.expr(args[0]), T('i16'), args[0]);
    const f = args[1];
    const uf = f.k === 'id' && g.funcs.get(f.name);
    if (!uf) throw g.err('the second argument of attachInterrupt must be the name of one of your functions', f);
    if (uf.params.length) throw g.err(`interrupt function ${f.name}() must not take parameters`, f);
    const mode = g.convert(g.expr(args[2]), T('u8'), args[2]);
    return { c: `$.attachInterrupt(${n}, ${uf.js}, ${mode})`, t: T('void') };
  },
  detachInterrupt: fn('$.detachInterrupt', 'void', ['i16']),
  digitalPinToInterrupt: fn('$.pinToInterrupt', 'i16', ['u8']),
  interrupts: fn('$.nop', 'void', []),
  noInterrupts: fn('$.nop', 'void', []),
  sei: fn('$.nop', 'void', []),
  cli: fn('$.nop', 'void', []),
  yield: fn('$.nop', 'void', []),
  F: (g, args, node) => {
    if (args.length !== 1 || args[0].k !== 'str') throw g.err('F() takes a text string: F("...")', node);
    return g.expr(args[0]);
  },
  PSTR: (g, args, node) => BUILTINS.F(g, args, node),
  // character tests
  isDigit: charTest('/[0-9]/'),
  isdigit: charTest('/[0-9]/'),
  isAlpha: charTest('/[A-Za-z]/'),
  isalpha: charTest('/[A-Za-z]/'),
  isAlphaNumeric: charTest('/[A-Za-z0-9]/'),
  isalnum: charTest('/[A-Za-z0-9]/'),
  isSpace: charTest('/\\s/'),
  isspace: charTest('/\\s/'),
  isWhitespace: charTest('/[ \\t]/'),
  isUpperCase: charTest('/[A-Z]/'),
  isupper: charTest('/[A-Z]/'),
  isLowerCase: charTest('/[a-z]/'),
  islower: charTest('/[a-z]/'),
  isPunct: charTest('/[!-\\/:-@\\[-`{-~]/'),
  isHexadecimalDigit: charTest('/[0-9A-Fa-f]/'),
  isPrintable: charTest('/[ -~]/'),
  toupper: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `$.toupper(${r.c})`, t: T('char') };
  },
  tolower: (g, args, node) => {
    const [r] = numArgs(g, args, node, 1);
    return { c: `$.tolower(${r.c})`, t: T('char') };
  },
  // C strings
  strlen: (g, args, node) => {
    if (args.length !== 1) throw g.err('strlen() takes 1 argument', node);
    return { c: `${strArg(g, args[0])}.length`, t: T('u16') };
  },
  strcmp: (g, args, node) => {
    if (args.length !== 2) throw g.err('strcmp() takes 2 arguments', node);
    return { c: `$.compare(${strArg(g, args[0])}, ${strArg(g, args[1])})`, t: T('i16') };
  },
  strcpy: (g, args, node) => {
    if (args.length !== 2) throw g.err('strcpy() takes 2 arguments', node);
    return { c: `$.setStr(${charArrArg(g, args[0], 'strcpy')}, ${strArg(g, args[1])})`, t: T('void') };
  },
  strncpy: (g, args, node) => {
    if (args.length !== 3) throw g.err('strncpy() takes 3 arguments', node);
    const n = g.convert(g.expr(args[2]), T('i16'), args[2]);
    return { c: `$.setStr(${charArrArg(g, args[0], 'strncpy')}, ${strArg(g, args[1])}.slice(0, ${n}))`, t: T('void') };
  },
  strcat: (g, args, node) => {
    if (args.length !== 2) throw g.err('strcat() takes 2 arguments', node);
    const dst = charArrArg(g, args[0], 'strcat');
    return { c: `$.setStr(${dst}, $.str(${dst}) + ${strArg(g, args[1])})`, t: T('void') };
  },
  atoi: (g, args, node) => {
    if (args.length !== 1) throw g.err('atoi() takes 1 argument', node);
    return { c: `$.wrap16($.toInt(${strArg(g, args[0])}))`, t: T('i16') };
  },
  atol: (g, args, node) => {
    if (args.length !== 1) throw g.err('atol() takes 1 argument', node);
    return { c: `$.toInt(${strArg(g, args[0])})`, t: T('i32') };
  },
  atof: (g, args, node) => {
    if (args.length !== 1) throw g.err('atof() takes 1 argument', node);
    return { c: `$.toFloat(${strArg(g, args[0])})`, t: T('f') };
  },
  sprintf: (g, args, node) => {
    if (args.length < 2) throw g.err('sprintf(buffer, format, ...) needs at least 2 arguments', node);
    const dst = charArrArg(g, args[0], 'sprintf');
    const fmt = strArg(g, args[1]);
    const vals = args.slice(2).map((a) => {
      const r = g.expr(a);
      if (isCharArr(r.t)) return `$.str(${r.c})`;
      if (!isNum(r.t) && !isStr(r.t)) throw g.err(`can't format a '${typeName(r.t)}' with sprintf`, a);
      return r.c;
    });
    return { c: `$.sprintf(${dst}, 32767, ${fmt}, [${vals.join(', ')}])`, t: T('i16') };
  },
  snprintf: (g, args, node) => {
    if (args.length < 3) throw g.err('snprintf(buffer, size, format, ...) needs at least 3 arguments', node);
    const dst = charArrArg(g, args[0], 'snprintf');
    const n = g.convert(g.expr(args[1]), T('i16'), args[1]);
    const fmt = strArg(g, args[2]);
    const vals = args.slice(3).map((a) => {
      const r = g.expr(a);
      return isCharArr(r.t) ? `$.str(${r.c})` : r.c;
    });
    return { c: `$.sprintf(${dst}, ${n}, ${fmt}, [${vals.join(', ')}])`, t: T('i16') };
  },
  dtostrf: (g, args, node) => {
    if (args.length !== 4) throw g.err('dtostrf(value, width, precision, buffer) takes 4 arguments', node);
    const [v, w, p] = args.slice(0, 3).map((a, i) => g.convert(g.expr(a), T(i ? 'i16' : 'f'), a));
    const dst = charArrArg(g, args[3], 'dtostrf');
    return { c: `$.dtostrf(${v}, ${w}, ${p}, ${dst})`, t: T('cstr') };
  },
  itoa: (g, args, node) => {
    if (args.length !== 3) throw g.err('itoa(value, buffer, base) takes 3 arguments', node);
    const v = g.convert(g.expr(args[0]), T('i16'), args[0]);
    const dst = charArrArg(g, args[1], 'itoa');
    const base = g.convert(g.expr(args[2]), T('i16'), args[2]);
    return { c: `$.itoa(${v}, ${dst}, ${base})`, t: T('cstr') };
  },
};

/** Names the editor can autocomplete. */
KNOWN_NAMES.functions = Object.keys(BUILTINS);
KNOWN_NAMES.serial = Object.keys(SERIAL_META);
KNOWN_NAMES.string = ['length', 'charAt', 'indexOf', 'lastIndexOf', 'substring', 'toInt', 'toFloat', 'equals', 'equalsIgnoreCase', 'startsWith', 'endsWith', 'compareTo', 'c_str', 'toUpperCase', 'toLowerCase', 'trim', 'concat', 'replace', 'remove', 'setCharAt'];
KNOWN_NAMES.wire = Object.keys(WIRE_META);

// ---------------------------------------------------------------- entry point

/**
 * Translates a sketch. Returns { ok: true, code, factory, usesSerial } or { ok: false, errors }.
 * factory($, $lib) → { init, setup, loop, serialEvent } generator functions.
 */
export function compile(source) {
  wide = currentBoard().type === 'esp32';
  consts = wide ? ESP32_CONSTANTS : CONSTANTS;
  try {
    const pp = preprocess(source);
    const toks = expandMacros(lex(pp.text), pp.macros);
    const parser = new Parser(toks, pp.classes);
    const items = parser.parseProgram();
    const gen = new Gen(pp.classes, pp.includes);
    const code = gen.program(items);
    if (gen.errors.length) return { ok: false, errors: dedupe(gen.errors) };
    let factory;
    try {
      factory = new Function('$', '$lib', code);
    } catch (e) {
      return { ok: false, errors: [{ line: 1, col: 1, message: `internal translator error: ${e.message}` }], code };
    }
    return { ok: true, code, factory, usesSerial: gen.usesSerial, includes: [...pp.includes] };
  } catch (e) {
    if (e instanceof CompileError) return { ok: false, errors: [{ line: e.line, col: e.col, message: e.message }] };
    throw e;
  }
}

function dedupe(errors) {
  const seen = new Set();
  const out = [];
  for (const e of errors) {
    const key = `${e.line}:${e.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ line: e.line, col: e.col, message: e.message });
  }
  return out.sort((a, b) => a.line - b.line);
}
