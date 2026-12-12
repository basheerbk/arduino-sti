// The virtual Arduino Uno that runs translated sketches (see compiler.js).
//
// Time is counted in CPU cycles at 16 MHz. The sketch runs as a JavaScript generator: it
// pauses at delay(), pulseIn(), Serial waits and at the top of every loop, which lets this
// scheduler interleave timed events (PWM edges, tone(), servo pulses, sensor echoes) at
// the exact cycle they belong to.

import { BOARDS } from '../boards.js';

export const CLOCK_HZ = 16_000_000;
export const PinState = { Low: 0, High: 1, Input: 2, InputPullUp: 3 };

const US = 16; // cycles per microsecond
const MS = 16_000;
const RUN = 0, WAIT_TIME = 1, WAIT_PIN = 2, WAIT_SERIAL = 3, HALTED = 4;

// ---------------------------------------------------------------- formatting (Arduino Print class)

export function cstr(arr) {
  if (typeof arr === 'string') return arr;
  let s = '';
  for (let i = 0; i < arr.length && arr[i] !== 0; i++) s += String.fromCharCode(arr[i] & 255);
  return s;
}

function printInt(v, base) {
  v = Number(v);
  if (!Number.isFinite(v)) v = 0;
  if (base === 10 || !(base >= 2 && base <= 36)) return String(Math.trunc(v));
  return (v < 0 ? v >>> 0 : Math.trunc(v)).toString(base).toUpperCase();
}

export function printFloat(v, digits = 2) {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return 'inf';
  if (v > 4294967040 || v < -4294967040) return 'ovf';
  digits = Math.max(0, Math.min(digits | 0, 15));
  let s = '';
  let n = Math.fround(v);
  if (n < 0) {
    s = '-';
    n = -n;
  }
  let rounding = 0.5;
  for (let i = 0; i < digits; i++) rounding /= 10;
  n = Math.fround(n + rounding);
  const intPart = Math.floor(n);
  let rem = n - intPart;
  s += String(intPart);
  if (digits > 0) s += '.';
  for (let i = 0; i < digits; i++) {
    rem *= 10;
    const d = Math.min(9, Math.floor(rem));
    s += d;
    rem -= d;
  }
  return s;
}

/** How print() shows a value: tag from the translator ('i', 'f', 'c', 'b', 's', 'a'). */
export function fmt(v, tag, arg) {
  switch (tag) {
    case 'f':
      return printFloat(v, arg ?? 2);
    case 'c':
      return arg !== undefined ? printInt(v, arg) : String.fromCharCode(v & 255);
    case 'b':
      return arg !== undefined ? printInt(+v, arg) : v ? '1' : '0';
    case 's':
      return String(v);
    case 'a':
      return cstr(v);
    default:
      return printInt(v, arg ?? 10);
  }
}

// ---------------------------------------------------------------- event queue (binary heap)

class EventQueue {
  constructor() {
    this.h = [];
    this.seq = 0;
  }
  get size() {
    return this.h.length;
  }
  peekTime() {
    return this.h.length ? this.h[0].t : Infinity;
  }
  push(t, fn) {
    const ev = { t, fn, s: this.seq++, dead: false };
    const h = this.h;
    h.push(ev);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(h[p], h[i])) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
    return ev;
  }
  pop() {
    const h = this.h;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && this.less(h[l], h[m])) m = l;
        if (r < h.length && this.less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }
  less(a, b) {
    return a.t < b.t || (a.t === b.t && a.s < b.s);
  }
}

// ---------------------------------------------------------------- Serial

class SerialPort {
  constructor(mcu) {
    this.mcu = mcu;
    this.baud = 0;
    this.rx = [];
    this.timeout = 1000;
    this.txFree = 0;
  }
  begin(baud) {
    this.baud = baud || 9600;
  }
  end() {
    this.baud = 0;
  }
  *out(s) {
    const mcu = this.mcu;
    if (!this.baud) {
      mcu.serialWithoutBegin = true;
      return s.length;
    }
    if (!s.length) return 0;
    mcu.onSerial?.(s, mcu.now / CLOCK_HZ);
    // Bytes leave at the baud rate; a full 64-byte buffer makes print() wait, like on the board.
    const byte = (CLOCK_HZ * 10) / this.baud;
    this.txFree = Math.max(this.txFree, mcu.now) + s.length * byte;
    const free = this.txFree - 64 * byte;
    if (free > mcu.now) yield* mcu.waitCycles(free - mcu.now);
    return s.length;
  }
  *print(v, tag, arg) {
    return yield* this.out(fmt(v, tag, arg));
  }
  *println(v, tag, arg) {
    return yield* this.out((tag ? fmt(v, tag, arg) : '') + '\r\n');
  }
  *write(v, tag) {
    return yield* this.out(tag === 's' || tag === 'a' ? fmt(v, tag) : String.fromCharCode(v & 255));
  }
  *flush() {
    if (this.txFree > this.mcu.now) yield* this.mcu.waitCycles(this.txFree - this.mcu.now);
  }
  availableForWrite() {
    return 63;
  }
  available() {
    return this.rx.length;
  }
  read() {
    return this.rx.length ? this.rx.shift() : -1;
  }
  peek() {
    return this.rx.length ? this.rx[0] : -1;
  }
  setTimeout(ms) {
    this.timeout = ms;
  }
  /** Next byte, waiting up to the timeout (-1 if none came). */
  *timedRead() {
    if (!this.rx.length) {
      const mcu = this.mcu;
      mcu.waitUntil = mcu.now + this.timeout * MS;
      mcu.woke = false;
      yield WAIT_SERIAL;
    }
    return this.read();
  }
  *timedPeek() {
    if (!this.rx.length) {
      const mcu = this.mcu;
      mcu.waitUntil = mcu.now + this.timeout * MS;
      mcu.woke = false;
      yield WAIT_SERIAL;
    }
    return this.peek();
  }
  *readString() {
    let s = '';
    for (let c; (c = yield* this.timedRead()) >= 0; ) s += String.fromCharCode(c);
    return s;
  }
  *readStringUntil(term) {
    let s = '';
    for (let c; (c = yield* this.timedRead()) >= 0 && c !== (term & 255); ) s += String.fromCharCode(c);
    return s;
  }
  *find(target) {
    let i = 0;
    for (let c; (c = yield* this.timedRead()) >= 0; ) {
      i = c === target.charCodeAt(i) ? i + 1 : c === target.charCodeAt(0) ? 1 : 0;
      if (i === target.length) return true;
    }
    return false;
  }
  *parseNumber(float) {
    // skip anything that can't start a number
    for (;;) {
      const c = yield* this.timedPeek();
      if (c < 0) return 0;
      if ((c >= 48 && c <= 57) || c === 45 || (float && c === 46)) break;
      this.read();
    }
    let s = '';
    for (;;) {
      const c = yield* this.timedPeek();
      if (c < 0) break;
      const ch = String.fromCharCode(c);
      if (/[0-9]/.test(ch) || (ch === '-' && !s) || (float && ch === '.' && !s.includes('.'))) {
        s += ch;
        this.read();
      } else break;
    }
    return float ? Math.fround(parseFloat(s) || 0) : parseInt(s, 10) | 0 || 0;
  }
  *parseInt() {
    return yield* this.parseNumber(false);
  }
  *parseFloat() {
    return yield* this.parseNumber(true);
  }
  /** Text typed in the serial monitor. */
  receive(text) {
    for (const ch of new TextEncoder().encode(text)) {
      if (this.rx.length < 64) this.rx.push(ch); // the Uno's receive buffer holds 64 bytes
    }
    this.mcu.wake(WAIT_SERIAL);
  }
}

// ---------------------------------------------------------------- Wire (I2C)

class WireBus {
  constructor(mcu) {
    this.mcu = mcu;
    this.tx = [];
    this.rx = [];
    this.addr = 0;
  }
  begin() {}
  end() {}
  setClock() {}
  beginTransmission(addr) {
    this.addr = addr;
    this.tx = [];
  }
  write(b) {
    this.tx.push(b & 255);
    return 1;
  }
  endTransmission() {
    // ~90 µs per byte at 100 kHz (address byte + data)
    this.mcu.now += (this.tx.length + 1) * 90 * US;
    const ok = this.mcu.i2c?.transmit(this.addr, this.tx) ?? false;
    this.tx = [];
    return ok ? 0 : 2;
  }
  requestFrom(addr, n) {
    this.mcu.now += (n + 1) * 90 * US;
    this.rx = this.mcu.i2c?.read(addr, n) ?? [];
    return this.rx.length;
  }
  available() {
    return this.rx.length;
  }
  read() {
    return this.rx.length ? this.rx.shift() : -1;
  }
}

// ---------------------------------------------------------------- the board

export class VirtualUno {
  /**
   * @param program result of compile()
   * @param libs    classes for library objects (libraries.js)
   */
  constructor(program, libs, board = BOARDS.uno) {
    this.board = board;
    this.adcBits = board.adcBits;
    this.ledcChannels = {}; // ESP32 ledc: channel -> { freq, max, pins }
    this.ledcPins = {}; // ESP32 ledcAttach: pin -> { freq, max }
    this.now = 0; // program time (cycles)
    this.clock = 0; // simulated up to here
    this.lim = 0; // the program pauses once now reaches this
    this.ln = 0; // current sketch line (for error messages)
    this.evTime = null;
    this.state = RUN;
    this.waitUntil = Infinity;
    this.waitPin = -1;
    this.woke = false;
    this.ddr = new Uint8Array(board.pinCount);
    this.port = new Uint8Array(board.pinCount);
    this.input = new Uint8Array(board.pinCount);
    this.analog = new Float64Array(board.pinCount); // volts, by pin number
    this.pwm = new Array(board.pinCount).fill(null);
    this.toneState = null;
    this.isr = {};
    this.inIsr = false;
    this.queue = new EventQueue();
    this.Serial = new SerialPort(this);
    this.Wire = new WireBus(this);
    this.serialWithoutBegin = false;
    this.i2c = null; // { transmit(addr, bytes), read(addr, n) } — set by the engine
    this.env = null; // engine (sensor lookups)
    this.onPinsChanged = null;
    this.onSerial = null;
    this.onError = null;
    this.error = null;
    this.prog = program.factory(this, libs);
    this.main = this.mainLoop();
  }

  *mainLoop() {
    const p = this.prog;
    yield* p.init();
    yield* p.setup();
    for (;;) {
      yield* p.loop();
      if (p.serialEvent && this.Serial.rx.length) yield* p.serialEvent();
      if ((this.now += 16) >= this.lim) yield 0;
    }
  }

  /** Current time for devices: the event being handled, else the program/simulation time. */
  get time() {
    if (this.evTime !== null) return this.evTime;
    return this.state === RUN ? this.now : this.clock;
  }
  get seconds() {
    return this.clock / CLOCK_HZ;
  }

  /** Run fn after `cycles` (from the current time). Returns a handle with .dead to cancel. */
  schedule(cycles, fn) {
    return this.queue.push(this.time + Math.max(1, Math.round(cycles)), fn);
  }

  // ---------- scheduler

  run(cycles) {
    if (this.state === HALTED) return;
    const target = this.clock + cycles;
    const q = this.queue;
    for (let guard = 0; guard < 2_000_000; guard++) {
      const next = q.peekTime();
      if (this.state === RUN) {
        if (next <= this.now) {
          this.runEvent();
          continue;
        }
        if (this.now >= target) break;
        this.lim = Math.min(next, target);
        if (!this.step()) return;
      } else if (this.state === HALTED) {
        return;
      } else {
        if (this.woke) {
          this.woke = false;
          this.now = Math.max(this.now, this.wokeAt ?? this.now);
          this.state = RUN;
          continue;
        }
        const until = this.waitUntil;
        const t = Math.min(next, until);
        if (t > target) break;
        if (next <= until) {
          this.runEvent();
          continue;
        }
        this.now = Math.max(this.now, until);
        this.state = RUN;
      }
    }
    this.clock = Math.max(target, this.state === RUN ? this.now : this.clock);
  }

  runEvent() {
    const ev = this.queue.pop();
    if (ev.dead) return;
    this.evTime = ev.t;
    try {
      ev.fn();
    } finally {
      this.evTime = null;
    }
  }

  step() {
    let r;
    try {
      r = this.main.next();
    } catch (e) {
      this.halt(e);
      return false;
    }
    if (r.done) {
      this.state = HALTED;
      return false;
    }
    if (r.value) {
      this.state = r.value;
      if (this.woke && r.value !== WAIT_TIME) {
        // woken while it was still preparing to wait
        this.woke = false;
        this.state = RUN;
      }
    }
    return true;
  }

  halt(e) {
    this.state = HALTED;
    const msg = e instanceof RangeError ? 'too much recursion (a function keeps calling itself)' : e?.message ?? String(e);
    this.error = { line: this.ln, message: msg };
    this.onError?.(this.error);
  }

  /** A pin or serial event the program may be waiting for. */
  wake(kind, pin) {
    if (this.state !== kind) return;
    if (kind === WAIT_PIN && pin !== this.waitPin) return;
    this.woke = true;
    this.wokeAt = this.evTime ?? this.clock;
  }

  *waitCycles(n) {
    if (n <= 0) return;
    this.waitUntil = this.now + n;
    yield WAIT_TIME;
  }

  /** Waits until digitalRead(pin) == level; false on timeout. */
  *waitLevel(pin, level, deadline) {
    while (this.read(pin) !== level) {
      if (this.now >= deadline) return false;
      this.waitPin = pin;
      this.waitUntil = deadline;
      this.woke = false;
      yield WAIT_PIN;
    }
    return true;
  }

  // ---------- pins

  pinState(pin) {
    if (this.ddr[pin]) return this.port[pin] ? PinState.High : PinState.Low;
    return this.port[pin] ? PinState.InputPullUp : PinState.Input;
  }
  notify() {
    this.onPinsChanged?.();
  }
  read(pin) {
    return this.ddr[pin] ? this.port[pin] : this.input[pin];
  }
  /** Sets an output level from a timed event (PWM, tone, servo). */
  setOutput(pin, level) {
    level = level ? 1 : 0;
    if (this.port[pin] === level && this.ddr[pin]) return;
    this.port[pin] = level;
    this.ddr[pin] = 1;
    this.notify();
  }
  /** A part drives an input pin. */
  setInput(pin, value) {
    value = value ? 1 : 0;
    if (this.input[pin] === value) return;
    this.input[pin] = value;
    if (this.state === WAIT_PIN) this.wake(WAIT_PIN, pin);
    const n = this.board.interrupt(pin);
    const isr = n >= 0 && this.isr[n];
    if (isr && !this.ddr[pin]) {
      const m = isr.mode;
      if (m === 1 || (m === 3 && value) || (m === 2 && !value) || (m === 0 && !value)) this.runIsr(isr.fn);
    }
  }
  runIsr(f) {
    if (this.inIsr || this.state === HALTED) return;
    this.inIsr = true;
    const saveNow = this.now;
    const saveLim = this.lim;
    const saveLn = this.ln;
    this.lim = Infinity;
    try {
      const g = f();
      for (let i = 0; i < 100000 && !g.next().done; i++);
    } catch (e) {
      this.halt(e);
    } finally {
      this.inIsr = false;
      this.lim = saveLim;
      this.ln = saveLn;
      if (this.state !== RUN) this.now = saveNow;
    }
  }
  stopPwm(pin) {
    const h = this.pwm[pin];
    if (!h) return;
    h.dead = true;
    for (const e of h.evs) e.dead = true;
    this.pwm[pin] = null;
  }
  validPin(pin) {
    return this.board.validPin(pin);
  }

  // ---------- Arduino API (called from translated code)

  nop() {}
  pinMode(pin, mode) {
    this.now += 50;
    if (!this.validPin(pin)) return;
    const prev = this.pinState(pin);
    if (mode === 1 && !this.board.canOutput(pin)) return;
    if (mode === 1) this.ddr[pin] = 1;
    else {
      this.ddr[pin] = 0;
      this.port[pin] = mode === 2 ? 1 : 0;
      this.stopPwm(pin);
    }
    if (this.pinState(pin) !== prev) this.notify();
  }
  digitalWrite(pin, v) {
    this.now += 64;
    if (!this.board.canOutput(pin)) return;
    this.stopPwm(pin);
    const level = v ? 1 : 0;
    if (this.port[pin] === level) return;
    this.port[pin] = level;
    this.notify();
  }
  digitalRead(pin) {
    this.now += 50;
    if (!this.validPin(pin)) return 0;
    return this.read(pin);
  }
  analogRead(pin) {
    this.now += 112 * US;
    const ch = this.board.analogPin(pin);
    if (ch < 0) return 0;
    const full = 1 << this.adcBits;
    return Math.min(full - 1, Math.floor((this.analog[ch] * full) / this.board.volts));
  }
  analogReadResolution(bits) {
    this.adcBits = Math.max(1, Math.min(12, bits));
  }
  analogWrite(pin, val) {
    this.now += 80;
    if (!this.board.canOutput(pin)) return;
    this.pwmOut(pin, Math.max(0, Math.min(255, val)), 255, this.board.pwmFreq(pin));
  }
  /** `val` out of `max` as a square wave at `freq` Hz (0 = this pin can't, so just HIGH or LOW). */
  pwmOut(pin, val, max, freq) {
    this.stopPwm(pin);
    const prev = this.pinState(pin);
    this.ddr[pin] = 1;
    if (val <= 0 || val >= max || !freq) {
      this.port[pin] = (freq ? val >= max : val > max / 2) ? 1 : 0;
      if (this.pinState(pin) !== prev) this.notify();
      return;
    }
    const period = CLOCK_HZ / Math.min(freq, 5000); // faster looks the same and only slows the page
    const high = Math.round((period * val) / max);
    const h = { dead: false, evs: [] };
    const cycle = () => {
      if (h.dead) return;
      this.setOutput(pin, 1);
      h.evs = [this.schedule(high, () => this.setOutput(pin, 0)), this.schedule(period, cycle)];
    };
    this.pwm[pin] = h;
    cycle();
  }

  // ---------- ESP32 ledc (both the 3.x pin style and the 2.x channel style)

  ledcAttach(pin, freq, bits) {
    if (!this.board.canOutput(pin)) return false;
    this.ledcPins[pin] = { freq, max: (1 << bits) - 1 };
    return true;
  }
  ledcSetup(channel, freq, bits) {
    this.ledcChannels[channel] = { freq, max: (1 << bits) - 1, pins: this.ledcChannels[channel]?.pins ?? [] };
    return freq;
  }
  ledcAttachPin(pin, channel) {
    if (this.board.canOutput(pin)) this.ledcChannels[channel]?.pins.push(pin);
  }
  ledcWrite(target, duty) {
    this.now += 80;
    const channel = this.ledcChannels[target];
    const own = this.ledcPins[target];
    const set = own ?? channel;
    if (!set) return;
    // A duty of exactly 2^bits also means "always on", as on the real chip.
    for (const pin of own ? [target] : channel.pins) this.pwmOut(pin, Math.min(set.max, duty), set.max, set.freq);
  }
  *delay(ms) {
    yield* this.waitCycles(ms * MS);
  }
  *delayMicroseconds(us) {
    const c = us * US;
    if (c <= 160) this.now += c;
    else yield* this.waitCycles(c);
  }
  millis() {
    return Math.floor(this.time / MS) >>> 0;
  }
  micros() {
    return (Math.floor(this.time / US / 4) * 4) >>> 0;
  }
  tone(pin, freq, duration) {
    if (!this.validPin(pin)) return;
    if (this.toneState && this.toneState.pin !== pin) return; // one tone at a time, like the Uno
    this.stopTone();
    this.stopPwm(pin);
    if (freq < 31) freq = 31;
    const half = CLOCK_HZ / freq / 2;
    const st = { pin, dead: false, level: 0, ev: null, stop: null };
    this.toneState = st;
    const toggle = () => {
      if (st.dead) return;
      st.level ^= 1;
      this.setOutput(pin, st.level);
      st.ev = this.schedule(half, toggle);
    };
    toggle();
    if (duration > 0) st.stop = this.schedule(duration * MS, () => this.noTone(pin));
  }
  stopTone() {
    const st = this.toneState;
    if (!st) return;
    st.dead = true;
    if (st.ev) st.ev.dead = true;
    if (st.stop) st.stop.dead = true;
    this.toneState = null;
  }
  noTone(pin) {
    if (this.toneState?.pin !== pin) return;
    this.stopTone();
    this.setOutput(pin, 0);
  }
  *pulseIn(pin, level, timeout = 1000000) {
    level = level ? 1 : 0;
    const deadline = this.now + timeout * US;
    if (!(yield* this.waitLevel(pin, level ^ 1, deadline))) return 0; // let a pulse in progress finish
    if (!(yield* this.waitLevel(pin, level, deadline))) return 0;
    const start = this.now;
    if (!(yield* this.waitLevel(pin, level ^ 1, deadline))) return 0;
    return Math.round((this.now - start) / US) >>> 0;
  }
  shiftOut(dataPin, clockPin, order, value) {
    for (let i = 0; i < 8; i++) {
      const bit = order === 0 ? (value >> i) & 1 : (value >> (7 - i)) & 1;
      this.digitalWrite(dataPin, bit);
      this.digitalWrite(clockPin, 1);
      this.digitalWrite(clockPin, 0);
    }
  }
  attachInterrupt(n, fn, mode) {
    if (n >= 0) this.isr[n] = { fn, mode };
  }
  detachInterrupt(n) {
    this.isr[n] = null;
  }
  pinToInterrupt(pin) {
    return this.board.interrupt(pin);
  }

  // ---------- math helpers

  map(x, inMin, inMax, outMin, outMax) {
    if (inMax === inMin) return outMin;
    return (Math.trunc(Math.imul(x - inMin, outMax - outMin) / (inMax - inMin)) + outMin) | 0;
  }
  constrain(x, a, b) {
    return x < a ? a : x > b ? b : x;
  }
  random(a, b) {
    if (b === undefined) return a <= 0 ? 0 : Math.floor(Math.random() * a);
    if (a >= b) return a;
    return a + Math.floor(Math.random() * (b - a));
  }
  round(x) {
    return (x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5)) | 0;
  }
  fmod(a, b) {
    return a % b;
  }
  isinf(x) {
    return x === Infinity || x === -Infinity;
  }
  wrap16(x) {
    return (x << 16) >> 16;
  }
  ctest(re, c) {
    return re.test(String.fromCharCode(c & 255));
  }
  toupper(c) {
    return c >= 97 && c <= 122 ? c - 32 : c;
  }
  tolower(c) {
    return c >= 65 && c <= 90 ? c + 32 : c;
  }

  // ---------- strings

  fmt(v, tag, arg) {
    return fmt(v, tag, arg);
  }
  str(x) {
    return cstr(x);
  }
  carr(size, s) {
    const a = new Int8Array(size);
    for (let i = 0; i < s.length && i < size; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  setStr(arr, s) {
    const n = Math.min(s.length, arr.length - 1);
    for (let i = 0; i < n; i++) arr[i] = s.charCodeAt(i);
    arr[Math.max(0, n)] = 0;
  }
  charAt(s, i) {
    if (typeof s !== 'string') return s[i] ?? 0;
    if (i < 0 || i >= s.length) return 0;
    const c = s.charCodeAt(i) & 255;
    return c > 127 ? c - 256 : c;
  }
  setCharAt(s, i, c) {
    if (i < 0 || i >= s.length) return s;
    return s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1);
  }
  substring(s, a, b = s.length) {
    if (a > b) [a, b] = [b, a];
    return s.slice(Math.max(0, a), Math.min(s.length, b));
  }
  remove(s, i, n = s.length) {
    if (i < 0 || i >= s.length) return s;
    return s.slice(0, i) + s.slice(i + n);
  }
  toInt(s) {
    const m = /^\s*([+-]?\d+)/.exec(cstr(s));
    return m ? Number(BigInt.asIntN(32, BigInt(m[1]))) : 0;
  }
  toFloat(s) {
    const v = parseFloat(cstr(s));
    return Number.isNaN(v) ? 0 : Math.fround(v);
  }
  compare(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  sprintf(arr, max, format, vals) {
    let k = 0;
    const out = format.replace(/%([-+ 0#]*)(\d+|\*)?(?:\.(\d+))?(hh|h|ll|l)?([diuxXoscfeEgG%])/g, (all, flags, width, prec, len, conv) => {
      if (conv === '%') return '%';
      let v = vals[k++];
      let s;
      switch (conv) {
        case 'd':
        case 'i':
          v = Number(v) || 0;
          if (len !== 'l' && len !== 'll' && this.board.volts === 5) v = (v << 16) >> 16; // %d reads a 16-bit int on the Uno
          s = String(Math.trunc(v));
          if (flags.includes('+') && v >= 0) s = '+' + s;
          break;
        case 'u':
        case 'x':
        case 'X':
        case 'o': {
          v = Number(v) || 0;
          v = len === 'l' || len === 'll' || this.board.volts !== 5 ? v >>> 0 : v & 0xffff;
          s = v.toString(conv === 'u' ? 10 : conv === 'o' ? 8 : 16);
          if (conv === 'X') s = s.toUpperCase();
          break;
        }
        case 'c':
          s = String.fromCharCode(Number(v) & 255);
          break;
        case 's':
          s = typeof v === 'string' ? v : cstr(v ?? '');
          if (prec !== undefined) s = s.slice(0, +prec);
          break;
        default:
          s = '?'; // the Uno's sprintf has no float support — use dtostrf()
      }
      const w = width === '*' ? 0 : +(width ?? 0);
      if (s.length < w) {
        if (flags.includes('-')) s = s.padEnd(w);
        else if (flags.includes('0') && /[diuxXo]/.test(conv)) {
          const neg = s.startsWith('-');
          s = (neg ? '-' : '') + s.slice(neg ? 1 : 0).padStart(w - (neg ? 1 : 0), '0');
        } else s = s.padStart(w);
      }
      return s;
    });
    const limit = Math.min(arr.length, max);
    if (limit > 0) {
      const n = Math.min(out.length, limit - 1);
      for (let i = 0; i < n; i++) arr[i] = out.charCodeAt(i);
      arr[n] = 0;
    }
    return out.length;
  }
  dtostrf(v, width, prec, arr) {
    let s = printFloat(v, prec);
    if (width < 0) s = s.padEnd(-width);
    else s = s.padStart(width);
    this.setStr(arr, s);
    return s;
  }
  itoa(v, arr, base) {
    const s = base === 10 ? String(v) : (v & 0xffff).toString(base);
    this.setStr(arr, s);
    return s;
  }
}
