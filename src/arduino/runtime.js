// The virtual Arduino Uno or ESP32 that runs translated sketches (see cpp/compile.js).
//
// Time is counted in CPU cycles at 16 MHz. The sketch runs as a JavaScript generator: it
// pauses at delay(), pulseIn(), Serial waits and at the top of every loop, which lets this
// scheduler interleave timed events (PWM edges, tone(), servo pulses, sensor echoes) at
// the exact cycle they belong to.
//
// What a sketch does with memory and text (pointers, arrays, sprintf…) is in cpp/memory.js and
// cpp/text.js. Text is kept as bytes: one JavaScript character for each byte of its UTF-8 form.

import { BOARDS } from '../boards.js';
import { IrInput } from './ir.js';
import { MEMORY, Ptr, explain } from './cpp/memory.js';
import { TEXT } from './cpp/text.js';
import { RTOS, GONE } from './rtos.js';

export const CLOCK_HZ = 16_000_000;
export const PinState = { Low: 0, High: 1, Input: 2, InputPullUp: 3, InputPullDown: 4, Analog: 100 }; // Analog + 0…255: a DAC pin

const US = 16; // cycles per microsecond
const MS = 16_000;
const BOOT_TIME = 300 * MS; // an ESP32 that restarts or wakes from deep sleep, until setup()
const RUN = 0, WAIT_TIME = 1, WAIT_PIN = 2, WAIT_SERIAL = 3, HALTED = 4, REBOOT = 5;

/** What the board keeps without power. Like the real one, it stays when another sketch is loaded. */
const FLASH = { eeprom: new Uint8Array(4096).fill(255), nvs: new Map() };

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

// ---------------------------------------------------------------- Serial and Wire

/** Reading with a timeout, the same for everything that data comes from. */
class Stream {
  constructor(mcu) {
    this.mcu = mcu;
    this.rx = [];
    this.timeout = 1000;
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
  *flush() {}
  availableForWrite() {
    return 0;
  }
  setTimeout(ms) {
    this.timeout = ms;
  }
  getTimeout() {
    return this.timeout;
  }
  *arrive() {}
  /** Next byte, waiting up to the timeout (-1 if none came). */
  *timedRead() {
    if (!this.rx.length) yield* this.arrive();
    return this.read();
  }
  *timedPeek() {
    if (!this.rx.length) yield* this.arrive();
    return this.peek();
  }
  *readString() {
    let s = '';
    for (let c; (c = yield* this.timedRead()) >= 0; ) s += String.fromCharCode(c);
    return s;
  }
  *readStringUntil(end) {
    let s = '';
    for (let c; (c = yield* this.timedRead()) >= 0 && c !== (end & 255); ) s += String.fromCharCode(c);
    return s;
  }
  *readBytes(p, n) {
    let k = 0;
    for (let c; k < n && (c = yield* this.timedRead()) >= 0; k++) this.mcu.poke(p, k, c);
    return k;
  }
  *readBytesUntil(end, p, n) {
    let k = 0;
    for (let c; k < n && (c = yield* this.timedRead()) >= 0 && c !== (end & 255); k++) this.mcu.poke(p, k, c);
    return k;
  }
  *find(text) {
    return yield* this.findUntil(text, '');
  }
  *findUntil(text, end) {
    let seen = '';
    if (!text.length) return true;
    for (let c; (c = yield* this.timedRead()) >= 0; ) {
      seen = (seen + String.fromCharCode(c)).slice(-Math.max(text.length, end.length));
      if (seen.endsWith(text)) return true;
      if (end && seen.endsWith(end)) return false;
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
}

class SerialPort extends Stream {
  /** monitor: what is sent shows up in the serial monitor. */
  constructor(mcu, monitor) {
    super(mcu);
    this.monitor = monitor;
    this.reset();
  }
  reset() {
    this.baud = 0;
    this.rx = [];
    this.timeout = 1000;
    this.txFree = 0;
    this.receiver = null;
    this.decoder = new TextDecoder();
  }
  begin(baud) {
    this.baud = baud || 9600;
  }
  end() {
    this.baud = 0;
  }
  baudRate() {
    return this.baud;
  }
  updateBaudRate(baud) {
    this.baud = baud;
  }
  setRxBufferSize(n) {
    return n;
  }
  setTxBufferSize(n) {
    return n;
  }
  setDebugOutput() {}
  setPins() {
    return true;
  }
  setRxFIFOFull() {
    return true;
  }
  setRxTimeout() {
    return true;
  }
  onReceive(fn) {
    this.receiver = fn;
  }
  *out(s) {
    const mcu = this.mcu;
    if (!this.baud) {
      if (this.monitor) mcu.serialWithoutBegin = true;
      return s.length;
    }
    if (!s.length) return 0;
    if (this.monitor) {
      const text = this.decode(s);
      if (text) mcu.onSerial?.(text, mcu.now / CLOCK_HZ);
    }
    // Bytes leave at the baud rate; a full 64-byte buffer makes print() wait, like on the board.
    const byte = (CLOCK_HZ * 10) / this.baud;
    this.txFree = Math.max(this.txFree, mcu.now) + s.length * byte;
    const free = this.txFree - 64 * byte;
    if (free > mcu.now) yield* mcu.waitCycles(free - mcu.now);
    return s.length;
  }
  /** Bytes → text. A letter like ° or അ has several bytes, which may arrive one by one. */
  decode(s) {
    // eslint-disable-next-line no-control-regex
    if (!this.open && /^[\x00-\x7f]*$/.test(s)) return s;
    const text = this.decoder.decode(Uint8Array.from(s, (c) => c.charCodeAt(0)), { stream: true });
    this.open = s.charCodeAt(s.length - 1) > 127;
    return text;
  }
  *flush() {
    if (this.txFree > this.mcu.now) yield* this.mcu.waitCycles(this.txFree - this.mcu.now);
  }
  availableForWrite() {
    return 63;
  }
  *arrive() {
    const mcu = this.mcu;
    mcu.waitUntil = mcu.now + this.timeout * MS;
    mcu.woke = false;
    yield WAIT_SERIAL;
  }
  /** Text typed in the serial monitor. */
  receive(text) {
    for (const ch of new TextEncoder().encode(text)) {
      if (this.rx.length < (this.mcu.wide ? 256 : 64)) this.rx.push(ch); // the board's receive buffer
    }
    this.mcu.wake(WAIT_SERIAL);
    if (this.receiver) this.mcu.later(MS, () => this.receiver && this.mcu.runIsr(this.receiver));
  }
}

class WireBus extends Stream {
  constructor(mcu) {
    super(mcu);
    this.tx = [];
    this.addr = 0;
    this.most = mcu.wide ? 128 : 32; // bytes that fit into one message
    this.pins = null; // ESP32: other pins than the usual SDA and SCL
    this.setClock(100000);
  }
  /** begin(), begin(own address), and on an ESP32 begin(sda, scl, clock) */
  begin(sda, scl, hertz) {
    if (this.mcu.wide && scl !== undefined) this.setPins(sda, scl);
    if (hertz) this.setClock(hertz);
    return true;
  }
  end() {}
  setPins(sda, scl) {
    this.pins = sda < 0 || scl < 0 ? null : [sda, scl];
    return true;
  }
  setClock(hertz) {
    this.hertz = Math.min(1e6, Math.max(1e4, hertz));
    this.byteTime = Math.round((9 * 16e6) / this.hertz); // 8 bits and the answer
  }
  getClock() {
    return this.hertz;
  }
  setBufferSize(n) {
    return (this.most = Math.max(32, n));
  }
  setTimeOut() {}
  onReceive() {}
  onRequest() {}
  beginTransmission(addr) {
    this.addr = addr & 127;
    this.tx = [];
  }
  write(b) {
    if (this.tx.length >= this.most) return 0;
    this.tx.push(b & 255);
    return 1;
  }
  *out(s) {
    let n = 0;
    while (n < s.length && this.write(s.charCodeAt(n))) n++;
    return n;
  }
  endTransmission() {
    this.mcu.now += (this.tx.length + 1) * this.byteTime; // the address is a byte too
    const ok = this.mcu.i2c?.transmit(this.addr, this.tx) ?? false;
    this.tx = [];
    return ok ? 0 : 2;
  }
  requestFrom(addr, n) {
    this.mcu.now += (n + 1) * this.byteTime;
    this.rx = this.mcu.i2c?.read(addr & 127, n) ?? [];
    return this.rx.length;
  }
}

// ---------------------------------------------------------------- the board

/** One step of the random numbers of the Uno's C library, so they are the same as on the board. */
function shuffle(x) {
  x = x | 0 || 123459876;
  x = 16807 * (x % 127773) - 2836 * Math.trunc(x / 127773);
  return x < 0 ? x + 2147483647 : x;
}

export class VirtualUno {
  /**
   * @param program result of compile()
   * @param libs    classes for library objects (libraries.js)
   * @param board   from boards.js
   */
  constructor(program, libs, board = BOARDS.uno) {
    this.board = board;
    this.wide = board.type === 'esp32'; // 32-bit numbers
    this.program = program;
    this.libs = libs;
    this.now = 0; // program time (cycles)
    this.clock = 0; // simulated up to here
    this.lim = 0; // the program pauses once now reaches this
    this.evTime = null;
    this.input = new Uint8Array(board.pinCount);
    this.analog = new Float64Array(board.pinCount); // volts, by pin number (NaN: nothing is connected)
    this.queue = new EventQueue();
    this.Serial = new SerialPort(this, true);
    this.serialWithoutBegin = false;
    this.fullAt = null; // the line where a String could not grow any more
    this.i2c = null; // { transmit(addr, bytes), read(addr, n) } — set by the engine
    this.env = null; // engine (sensor lookups)
    this.onPinsChanged = null;
    this.onSerial = null;
    this.onError = null;
    this.error = null;
    this.kept = new Map(); // ESP32: RTC memory, which survives deep sleep
    this.resetReason = 1; // switched on
    this.boot(0);
  }

  /** Starts the sketch from the beginning. cause: why an ESP32 woke up (0: power or reset). */
  boot(cause) {
    const { board } = this;
    this.bootAt = this.now;
    this.boots = (this.boots ?? 0) + 1;
    this.cause = cause;
    this.adcBits = board.adcBits;
    this.aref = board.volts;
    this.pwmBits = 8; // analogWrite()
    this.pwmFreq = 0;
    this.ledcChannels = {}; // ESP32 ledc: channel -> { freq, max, pins }
    this.ledcPins = {}; // ESP32 ledcAttach: pin -> { freq, max, duty }
    this.ln = 0; // the line that runs now (tab number × 100000 + line)
    this.heap = 0; // bytes that malloc() has handed out
    this.longest = this.wide ? 110_000 : Math.max(0, 1900 - (this.program.memory?.used ?? 0)); // characters of a String
    this.state = RUN;
    this.waitUntil = Infinity;
    this.waitPin = -1;
    this.woke = false;
    this.ddr = new Uint8Array(board.pinCount);
    this.port = new Uint8Array(board.pinCount);
    this.pull = new Uint8Array(board.pinCount); // ESP32: 1 pull-up, 2 pull-down
    this.drain = new Uint8Array(board.pinCount); // ESP32: open drain
    this.gpio = new Uint8Array(board.pinCount); // ESP32: pinMode() was called
    this.dac = new Array(board.pinCount).fill(null);
    this.pwm = new Array(board.pinCount).fill(null);
    this.toneState = null;
    this.isr = {};
    this.inIsr = false;
    this.masked = false; // noInterrupts()
    this.late = new Set(); // interrupts that came while they were off
    this.timers = [];
    this.wakeAt = null;
    this.wakePins = [];
    this.rtcPull = new Map(); // pulls that stay on in deep sleep
    this.task = this.tasks = null; // FreeRTOS, see rtos.js
    this.repick = false;
    this.sliceEnd = Infinity;
    this.waitOn = null;
    this.eeprom = null;
    this.irInput = null;
    this.lastRandom = 1;
    this.lastRand = 1;
    this.seeded = false;
    this.Serial.reset();
    this.Wire = new WireBus(this);
    this.prog = this.program.factory(this, this.libs);
    this.main = this.mainLoop();
  }
  /** Everything stops, and the pins let go. */
  release() {
    this.stopTone();
    for (let pin = 0; pin < this.board.pinCount; pin++) this.stopPwm(pin);
    for (const t of this.timers) this.stopTimer(t);
    for (const list of [this.ddr, this.port, this.pull, this.drain, this.gpio]) list.fill(0);
    for (const [pin, pull] of this.rtcPull) this.pull[pin] = pull;
    this.dac.fill(null);
    this.isr = {};
    this.notify();
  }
  get Serial0() {
    return this.Serial;
  }
  get Serial1() {
    return (this.port1 ??= new SerialPort(this, false));
  }
  get Serial2() {
    return (this.port2 ??= new SerialPort(this, false));
  }
  get EEPROM() {
    return (this.eeprom ??= new this.libs.EEPROMClass(this, FLASH));
  }
  get ESP() {
    return (this.esp ??= new this.libs.EspClass(this));
  }

  // ---------- for the IRremote library (see ir.js)

  get ir() {
    return (this.irInput ??= new IrInput(this));
  }
  irOn(p, pin, gap, size, more, own) {
    this.ir.start(p, pin, gap, size, more, own);
  }
  irOff(p) {
    this.ir.stop(p);
  }
  irSeen(p) {
    this.ir.seen(p);
  }
  irRaw(p) {
    return this.ir.raw(p);
  }
  irLed(pin) {
    this.ir.setLed(pin);
  }
  get nvs() {
    return FLASH.nvs;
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
  /** The same for something the sketch started: a restart of the board cancels it. */
  later(cycles, fn) {
    const { boots } = this;
    return this.schedule(cycles, () => boots === this.boots && fn());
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
        if (this.repick || this.now >= this.sliceEnd) this.nextTask();
        if (this.now >= target) break;
        if (this.state !== RUN) continue;
        this.lim = Math.min(next, target, this.sliceEnd);
        if (!this.step()) return;
      } else if (this.state === HALTED) {
        return;
      } else {
        if (this.woke) {
          this.woke = false;
          this.now = Math.max(this.now, this.wokeAt ?? this.now);
          this.state = RUN;
          if (this.tasks) this.repick = true;
          continue;
        }
        if (this.repick) {
          this.now = Math.max(this.now, this.clock, this.signalAt ?? 0);
          this.nextTask();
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
        if (this.tasks) this.repick = true;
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
    if (r.value === REBOOT) {
      this.boot(this.cause);
      this.waitUntil = this.bootAt += BOOT_TIME;
      this.state = WAIT_TIME;
    }
    else if (r.value === GONE) this.nextTask();
    else if (r.value) {
      this.state = r.value;
      if (this.woke && r.value !== WAIT_TIME) {
        // woken while it was still preparing to wait
        this.woke = false;
        this.state = RUN;
      }
      if (this.tasks) this.nextTask();
    }
    return true;
  }

  halt(e) {
    this.state = HALTED;
    this.error = { ...this.placeOf(this.ln), message: explain(e) };
    this.onError?.(this.error);
  }

  /** → { line, file } of a line number in the running program. */
  placeOf(ln) {
    const f = Math.floor(ln / 100000);
    return { line: ln % 100000, file: f ? this.program.files?.[f] ?? null : null };
  }

  /** Joins two Strings. If the board has no memory for the result, the first one stays as it was. */
  join(a, b) {
    const text = a + b;
    if (text.length <= this.longest) return text;
    this.fullAt = this.ln;
    return a;
  }

  /** A pin, serial or FreeRTOS event the program may be waiting for. what: the pin, or what was signalled */
  wake(kind, what) {
    const at = this.evTime ?? this.clock;
    const waits = (t) => t.state === kind && (kind === WAIT_SERIAL || what === (kind === WAIT_PIN ? t.waitPin : t.waitOn));
    if (waits(this)) {
      this.woke = true;
      this.wokeAt = at;
    }
    for (const t of this.tasks ?? []) {
      if (t === this.task || !waits(t)) continue;
      t.woke = true;
      this.repick = true;
      this.signalAt = at;
    }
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
    if (this.dac[pin] !== null) return PinState.Analog + this.dac[pin];
    if (this.ddr[pin]) return !this.port[pin] ? PinState.Low : this.drain[pin] ? PinState.Input : PinState.High;
    const pull = this.wide ? this.pull[pin] : this.port[pin];
    return pull === 1 ? PinState.InputPullUp : pull === 2 ? PinState.InputPullDown : PinState.Input;
  }
  notify() {
    this.onPinsChanged?.();
  }
  read(pin) {
    return this.ddr[pin] && !(this.drain[pin] && this.port[pin]) ? this.port[pin] : this.input[pin];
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
    this.irInput?.edge(pin, value);
    if (this.state === WAIT_PIN) this.wake(WAIT_PIN, pin);
    const n = this.board.interrupt(pin);
    const isr = n >= 0 && this.isr[n];
    if (isr && !this.ddr[pin]) {
      const m = isr.mode;
      if (m === 1 || ((m === 3 || m === 4) && value) || ((m === 2 || m === 0) && !value)) this.interrupt(n);
    }
  }
  /** Interrupt n happens: its function runs now, or as soon as interrupts are allowed again. */
  interrupt(n) {
    if (this.masked || this.inIsr) this.late.add(n);
    else if (this.isr[n]) this.runIsr(this.isr[n].fn);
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
      this.ln = saveLn;
    } catch (e) {
      this.halt(e);
    } finally {
      this.inIsr = false;
      this.lim = saveLim;
      if (this.state !== RUN) this.now = saveNow;
    }
    this.catchUp();
  }
  catchUp() {
    for (let i = 0; i < 100 && this.late.size && !this.masked && !this.inIsr; i++) {
      const [n] = this.late;
      this.late.delete(n);
      this.interrupt(n);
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
  nopTrue() {
    return true;
  }
  nopFalse() {
    return false;
  }
  nopZero() {
    return 0;
  }
  digitalPinToAnalogChannel(pin) {
    return [11, 13, 12, 15, 10, 36, 37, 38, 39, 32, 33, 34, 35, 14, 27, 25, 26].includes(pin) || this.board.analogPin(pin) >= 0 ? pin : -1;
  }
  getCpuFrequencyMhz() {
    return 240;
  }
  getXtalFrequencyMhz() {
    return 40;
  }
  getApbFrequency() {
    return 80000000;
  }
  /** pinMode() of a sketch. The numbers behind INPUT and OUTPUT differ between the boards. */
  mode(pin, m) {
    if (!this.wide) {
      this.pinMode(pin, m);
      return;
    }
    if (!this.validPin(pin)) return;
    this.drain[pin] = m & 0x10 ? 1 : 0;
    this.pinMode(pin, m & 2 ? 1 : m & 4 ? 2 : m & 8 ? 3 : 0);
  }
  /** mode: 0 input, 1 output, 2 input with pull-up, 3 input with pull-down */
  pinMode(pin, mode) {
    this.now += 50;
    if (!this.validPin(pin)) return;
    const prev = this.pinState(pin);
    if (mode === 1 && !this.board.canOutput(pin)) return;
    this.dac[pin] = null;
    this.gpio[pin] = 1;
    if (this.wide) this.ledcRelease(pin);
    if (mode === 1) this.ddr[pin] = 1;
    else {
      this.ddr[pin] = 0;
      if (!this.wide) this.port[pin] = mode === 2 ? 1 : 0;
      this.stopPwm(pin);
    }
    this.pull[pin] = mode === 2 ? 1 : mode === 3 ? 2 : 0;
    if (this.pinState(pin) !== prev) this.notify();
  }
  digitalWrite(pin, v) {
    this.now += 64;
    if (!this.board.canOutput(pin)) return;
    if (this.wide && !this.gpio[pin]) return; // an ESP32 pin needs pinMode() first, also after analogWrite()
    this.stopPwm(pin);
    this.setPort(pin, v ? 1 : 0);
    this.irInput?.written(pin, v);
  }
  setPort(pin, level) {
    if (this.port[pin] === level) return;
    const prev = this.pinState(pin);
    this.port[pin] = level;
    if (this.pinState(pin) !== prev) this.notify();
  }
  digitalRead(pin) {
    this.now += 50;
    if (!this.validPin(pin)) return 0;
    return this.read(pin);
  }
  volts(pin) {
    const v = this.analog[pin];
    // nothing is connected: the pin picks up noise
    if (Number.isNaN(v)) return this.board.volts * (0.2 + 0.15 * Math.random());
    return v;
  }
  analogRead(pin) {
    this.now += 112 * US;
    const ch = this.board.analogPin(pin);
    if (ch < 0) return 0;
    const full = 1 << this.adcBits;
    return Math.min(full - 1, Math.floor((this.volts(ch) * full) / this.aref));
  }
  analogReference(mode) {
    this.aref = mode === 3 ? 1.1 : this.board.volts; // INTERNAL
  }
  analogReadMilliVolts(pin) {
    this.now += 112 * US;
    const ch = this.board.analogPin(pin);
    return ch < 0 ? 0 : Math.round(this.volts(ch) * 1000);
  }
  analogReadResolution(bits) {
    this.adcBits = Math.max(1, Math.min(16, bits));
  }
  analogWrite(pin, val) {
    this.now += 80;
    if (!this.board.canOutput(pin)) return;
    if (this.wide) {
      this.gpio[pin] = 0;
      if (!this.ledcPins[pin]) this.ledcAttach(pin, this.pwmFreq || 1000, this.pwmBits);
      this.ledcWrite(pin, val >>> 0);
      return;
    }
    const freq = this.board.pwmFreq(pin);
    // Most timers only take the lowest 8 bits of a number that is too big (256 is 0 again).
    // Pins 9 and 10 have a 16-bit timer: there, anything above 255 is fully on.
    if (freq && (val < 0 || val > 255)) val = pin === 9 || pin === 10 ? 255 : val & 255;
    if ((pin === 3 || pin === 11) && val > 0 && val < 255) this.irInput?.takeTimer(`analogWrite() on pin ${pin}`);
    this.pwmOut(pin, val, 255, freq);
  }
  analogWriteResolution(pin, bits) {
    this.pwmBits = bits;
    if (this.ledcPins[pin]) this.ledcChangeFrequency(pin, this.ledcPins[pin].freq, bits);
  }
  analogWriteFrequency(pin, freq) {
    this.pwmFreq = freq;
    if (this.ledcPins[pin]) this.ledcChangeFrequency(pin, freq, this.pwmBits);
  }
  /** `val` out of `max` as a square wave at `freq` Hz (0 = this pin can't, so just HIGH or LOW). */
  pwmOut(pin, val, max, freq) {
    const period = freq ? CLOCK_HZ / Math.min(freq, 5000) : 0; // faster looks the same and only slows the page
    const high = Math.round((period * val) / max);
    const wave = this.pwm[pin];
    if (wave?.period === period && val > 0 && val < max) {
      wave.high = high; // from the next wave on, like the chip does it: a loop that writes all the time doesn't restart it
      return;
    }
    this.stopPwm(pin);
    const prev = this.pinState(pin);
    this.ddr[pin] = 1;
    if (val <= 0 || val >= max || !freq) {
      this.port[pin] = (freq ? val >= max : val > max / 2) ? 1 : 0;
      if (this.pinState(pin) !== prev) this.notify();
      return;
    }
    const h = { dead: false, evs: [], period, high };
    const cycle = () => {
      if (h.dead) return;
      this.setOutput(pin, 1);
      h.evs = [this.schedule(h.high, () => this.setOutput(pin, 0)), this.schedule(period, cycle)];
    };
    this.pwm[pin] = h;
    cycle();
  }

  // ---------- ESP32 ledc (both the 3.x pin style and the 2.x channel style)

  ledcAttach(pin, freq, bits) {
    if (!this.board.canOutput(pin) || !freq || !bits || this.ledcPins[pin]) return false;
    this.gpio[pin] = 0;
    this.dac[pin] = null;
    this.ledcPins[pin] = { freq, max: 2 ** bits - 1, duty: 0 };
    this.pwmOut(pin, 0, 1, freq);
    return true;
  }
  ledcAttachChannel(pin, freq, bits, channel) {
    if (!this.ledcAttach(pin, freq, bits)) return false;
    this.ledcPins[pin].channel = channel;
    return true;
  }
  ledcRelease(pin) {
    delete this.ledcPins[pin];
    for (const c of Object.values(this.ledcChannels)) c.pins = c.pins.filter((p) => p !== pin);
    this.stopPwm(pin);
  }
  ledcDetach(pin) {
    if (!this.ledcPins[pin] && !Object.values(this.ledcChannels).some((c) => c.pins.includes(pin))) return false;
    this.ledcRelease(pin);
    const prev = this.pinState(pin);
    this.ddr[pin] = 0;
    if (this.pinState(pin) !== prev) this.notify();
    return true;
  }
  ledcSetup(channel, freq, bits) {
    this.ledcChannels[channel] = { freq, max: 2 ** bits - 1, duty: 0, pins: this.ledcChannels[channel]?.pins ?? [] };
    return freq;
  }
  ledcAttachPin(pin, channel) {
    if (!this.board.canOutput(pin) || !this.ledcChannels[channel]) return;
    this.gpio[pin] = 0;
    this.ledcChannels[channel].pins.push(pin);
  }
  ledcWrite(target, duty) {
    this.now += 80;
    const channel = this.ledcChannels[target];
    const own = this.ledcPins[target];
    const set = own ?? channel;
    if (!set) return false;
    set.duty = duty;
    // A duty of exactly 2^bits also means "always on", as on the real chip.
    for (const pin of own ? [target] : channel.pins) this.pwmOut(pin, Math.min(set.max, duty), set.max, set.freq);
    return true;
  }
  ledcWriteChannel(channel, duty) {
    let done = false;
    for (const [pin, set] of Object.entries(this.ledcPins)) if (set.channel === channel) done = this.ledcWrite(Number(pin), duty);
    return done;
  }
  ledcRead(pin) {
    return this.ledcPins[pin]?.duty ?? 0;
  }
  ledcReadFreq(pin) {
    const set = this.ledcPins[pin];
    return set?.duty ? set.freq : 0;
  }
  ledcChangeFrequency(pin, freq, bits) {
    const set = this.ledcPins[pin];
    if (!set || !freq || !bits) return 0;
    Object.assign(set, { freq, max: 2 ** bits - 1 });
    this.ledcWrite(pin, set.duty);
    return freq;
  }
  ledcWriteTone(pin, freq) {
    const set = this.ledcPins[pin];
    if (!set) return 0;
    if (freq) Object.assign(set, { freq, max: 1023 });
    this.ledcWrite(pin, freq ? 511 : 0);
    return freq;
  }
  ledcWriteNote(pin, note, octave) {
    const base = [4186, 4435, 4699, 4978, 5274, 5588, 5920, 6272, 6645, 7040, 7459, 7902];
    if (octave > 8 || !(note in base)) return 0;
    return this.ledcWriteTone(pin, Math.floor(base[note] / 2 ** (8 - octave)));
  }
  ledcFade(pin, from, to, ms, done = null) {
    const set = this.ledcPins[pin];
    if (!set) return false;
    const steps = Math.max(1, Math.min(200, Math.floor(ms / 5)));
    this.ledcWrite(pin, from);
    for (let k = 1; k <= steps; k++) {
      this.later((ms * MS * k) / steps, () => {
        if (this.ledcPins[pin] === set) this.ledcWrite(pin, Math.round(from + ((to - from) * k) / steps));
        if (k === steps && done) this.runIsr(done);
      });
    }
    return true;
  }
  dacWrite(pin, value) {
    if (!this.wide || (pin !== 25 && pin !== 26)) return false;
    const prev = this.pinState(pin);
    this.stopPwm(pin);
    this.gpio[pin] = 0;
    this.dac[pin] = value;
    if (this.pinState(pin) !== prev) this.notify();
    return true;
  }
  dacDisable(pin) {
    if (this.dac[pin] === null || this.dac[pin] === undefined) return false;
    this.dac[pin] = null;
    this.notify();
    return true;
  }
  /** Nobody touches the pin: a high number. */
  touchRead(pin) {
    return [4, 0, 2, 15, 13, 12, 14, 27, 33, 32].includes(pin) ? 70 + Math.floor(Math.random() * 8) : 0;
  }
  temperatureRead() {
    return 47 + Math.random() * 2;
  }
  *delay(ms) {
    yield* this.waitCycles(ms * MS);
  }
  /** Colours for NeoPixels go out on a pin, 1.25 µs for each bit. The sketch waits that long. */
  *showPixels(pin, p, n) {
    if (!(pin >= 0 && pin < this.board.pinCount)) return;
    this.env?.pixels?.send(pin, this.ddr[pin] ? this.as(p, Uint8Array).a.slice(p.i, p.i + n) : null);
    if (!this.wide) this.irInput?.darkFor(n * 10 * US);
    yield* this.waitCycles(n * 10 * US);
  }
  *delayMicroseconds(us) {
    const c = us * US;
    if (c <= 160) this.now += c;
    else yield* this.waitCycles(c);
  }
  millis() {
    return Math.floor((this.time - this.bootAt) / MS) >>> 0;
  }
  micros() {
    const us = Math.floor((this.time - this.bootAt) / US);
    return (this.wide ? us : us - (us % 4)) >>> 0; // the Uno counts in steps of 4
  }
  esp_timer_get_time() {
    return Math.floor((this.time - this.bootAt) / US);
  }
  tone(pin, freq, duration) {
    if (!this.validPin(pin)) return;
    if (this.toneState && this.toneState.pin !== pin) return; // one tone at a time, like the Uno
    if (!this.wide) this.irInput?.takeTimer('tone()');
    const half = CLOCK_HZ / Math.max(31, freq) / 2;
    let st = this.toneState;
    if (st) {
      st.half = half; // the wave goes on, so a loop that calls tone() all the time doesn't restart it
      if (st.stop) st.stop.dead = true;
    } else {
      this.stopPwm(pin);
      this.toneState = st = { pin, dead: false, level: 0, ev: null, stop: null, half };
      const toggle = () => {
        if (st.dead) return;
        st.level ^= 1;
        this.setOutput(pin, st.level);
        st.ev = this.schedule(st.half, toggle);
      };
      toggle();
    }
    st.stop = duration > 0 ? this.schedule(duration * MS, () => this.noTone(pin)) : null;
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
  shiftIn(dataPin, clockPin, order) {
    let value = 0;
    for (let i = 0; i < 8; i++) {
      this.digitalWrite(clockPin, 1);
      value |= this.digitalRead(dataPin) << (order === 0 ? i : 7 - i);
      this.digitalWrite(clockPin, 0);
    }
    return value;
  }

  // ---------- pin registers of the Uno: PORTB, DDRD, PINC…

  bank(name) {
    const b = name[name.length - 1];
    return b === 'D' ? [0, 8] : b === 'B' ? [8, 6] : [14, 6];
  }
  reg(name) {
    const [first, n] = this.bank(name);
    let v = 0;
    for (let i = 0; i < n; i++) {
      const pin = first + i;
      if (name.startsWith('PIN') ? this.read(pin) : name.startsWith('DDR') ? this.ddr[pin] : this.port[pin]) v |= 1 << i;
    }
    return v;
  }
  setReg(name, v) {
    const [first, n] = this.bank(name);
    let changed = false;
    this.now += 2;
    for (let i = 0; i < n; i++) {
      const pin = first + i;
      const bit = (v >> i) & 1;
      const list = name.startsWith('DDR') ? this.ddr : this.port;
      if (this.pwm[pin]) continue; // the timer has this pin
      const to = name.startsWith('PIN') ? list[pin] ^ bit : bit; // writing 1 to PINx switches the pin over
      if (list[pin] === to) continue;
      list[pin] = to;
      changed = true;
    }
    if (changed) this.notify();
    return v;
  }

  // ---------- interrupts

  /** attachInterrupt() of a sketch: RISING, FALLING… have other numbers on the ESP32. */
  attach(n, fn, mode) {
    this.attachInterrupt(n, fn, this.wide ? { 1: 3, 2: 2, 3: 1, 4: 0, 5: 4 }[mode & 15] ?? 1 : mode);
  }
  attachArg(n, fn, arg, mode) {
    this.attach(n, () => fn(arg), mode);
  }
  /** mode: 0 low, 1 change, 2 falling, 3 rising, 4 high */
  attachInterrupt(n, fn, mode) {
    if (n >= 0) this.isr[n] = { fn, mode };
  }
  detach(n) {
    this.isr[n] = null;
    this.late.delete(n);
  }
  pinToInterrupt(pin) {
    return this.board.interrupt(pin);
  }
  noInterrupts() {
    this.masked = true;
  }
  interrupts() {
    this.masked = false;
    this.catchUp();
  }

  // ---------- ESP32: hardware timers, sleep and restart

  timerBegin(freq) {
    const t = { freq: freq || 1000000, count: 0, from: this.time, on: true, fn: null, alarm: null, ev: null };
    this.timers.push(t);
    return t;
  }
  timerTicks(t) {
    return t.count + (t.on ? ((this.time - t.from) * t.freq) / CLOCK_HZ : 0);
  }
  stopTimer(t) {
    t.count = this.timerTicks(t);
    t.on = false;
    if (t.ev) t.ev.dead = true;
  }
  startTimer(t) {
    if (t.ev) t.ev.dead = true;
    if (!t.on) Object.assign(t, { on: true, from: this.time });
    if (!t.alarm) return;
    const left = t.alarm.at - this.timerTicks(t);
    if (left < 0 && !t.alarm.again) return;
    t.ev = this.later((Math.max(0, left) * CLOCK_HZ) / t.freq, () => {
      const { alarm } = t;
      if (alarm.again && (!alarm.times || --alarm.left > 0)) {
        Object.assign(t, { count: 0, from: this.time });
        this.startTimer(t);
      } else t.alarm = null;
      if (t.fn) {
        if (this.masked || this.inIsr) this.later(US, () => this.runIsr(t.fn));
        else this.runIsr(t.fn);
      }
    });
  }
  timerEnd(t) {
    this.stopTimer(t);
    t.fn = null;
  }
  timerStart(t) {
    this.startTimer(t);
  }
  timerStop(t) {
    this.stopTimer(t);
  }
  timerRestart(t) {
    this.timerWrite(t, 0);
  }
  timerWrite(t, v) {
    Object.assign(t, { count: v, from: this.time });
    if (t.on) this.startTimer(t);
  }
  timerRead(t) {
    return Math.floor(this.timerTicks(t));
  }
  timerReadMicros(t) {
    return Math.floor((this.timerTicks(t) * 1e6) / t.freq);
  }
  timerReadMillis(t) {
    return Math.floor((this.timerTicks(t) * 1e3) / t.freq);
  }
  timerReadSeconds(t) {
    return this.timerTicks(t) / t.freq;
  }
  timerAttachInterrupt(t, fn) {
    t.fn = fn;
  }
  timerDetachInterrupt(t) {
    t.fn = null;
  }
  timerAlarm(t, at, again, times) {
    t.alarm = { at, again, times, left: times };
    if (t.on) this.startTimer(t);
  }
  /** A variable in RTC memory: it keeps its value in deep sleep. */
  keep(name, make) {
    if (!this.kept.has(name)) this.kept.set(name, make());
    return this.kept.get(name);
  }
  *restart() {
    this.kept.clear();
    yield* this.reboot(0);
  }
  *reboot(cause) {
    this.release();
    this.cause = cause;
    this.resetReason = cause ? 8 : 3; // deep sleep, or restarted by the sketch
    yield REBOOT;
  }
  esp_reset_reason() {
    return this.resetReason;
  }
  sleepTimer(us) {
    this.wakeAt = us;
    return 0;
  }
  sleepPin(pin, level) {
    this.wakePins.push({ pins: [pin], level: level ? 1 : 0, all: false, cause: 2 });
    return 0;
  }
  sleepPins(mask, mode) {
    const pins = [];
    for (let p = 0; p < 40; p++) if (Math.floor(mask / 2 ** p) % 2) pins.push(p);
    this.wakePins.push({ pins, level: mode ? 1 : 0, all: !mode, cause: 3 });
    return 0;
  }
  wakeCause() {
    return this.cause;
  }
  setRtcPull(pin, pull) {
    const prev = this.pinState(pin);
    this.rtcPull.set(pin, pull);
    this.pull[pin] = pull;
    if (this.pinState(pin) !== prev) this.notify();
    return 0;
  }
  rtc_gpio_pullup_en(pin) {
    return this.setRtcPull(pin, 1);
  }
  rtc_gpio_pulldown_en(pin) {
    return this.setRtcPull(pin, 2);
  }
  rtc_gpio_pullup_dis(pin) {
    return this.pull[pin] === 1 ? this.setRtcPull(pin, 0) : 0;
  }
  rtc_gpio_pulldown_dis(pin) {
    return this.pull[pin] === 2 ? this.setRtcPull(pin, 0) : 0;
  }
  *deepSleep() {
    yield* this.Serial.flush();
    this.release();
    this.task = this.tasks = null; // everything else stops: other tasks, timers
    this.boots++;
    yield* this.reboot(yield* this.sleepUntil());
  }
  *deepSleepFor(us) {
    this.sleepTimer(us);
    yield* this.deepSleep();
  }
  *lightSleep() {
    yield* this.Serial.flush();
    this.cause = yield* this.sleepUntil();
    return 0;
  }
  /** Waits for what was chosen to wake the chip up → the cause (2 a pin, 3 several pins, 4 the timer). */
  *sleepUntil() {
    const end = this.wakeAt === null ? Infinity : this.now + this.wakeAt * US;
    for (;;) {
      for (const w of this.wakePins) {
        const hit = (p) => this.input[p] === w.level;
        if (w.all ? w.pins.every(hit) : w.pins.some(hit)) return w.cause;
      }
      if (this.now >= end) return 4;
      yield* this.waitCycles(this.wakePins.length ? Math.min(5 * MS, end - this.now) : end - this.now);
    }
  }
  /** exit(): the sketch ends here. */
  *exit() {
    yield* this.waitCycles(Infinity);
  }

  // ---------- math

  map(x, inMin, inMax, outMin, outMax) {
    if (inMax === inMin) return this.wide ? -1 : (outMin - 1) | 0;
    return (Math.trunc(Math.imul(x - inMin, outMax - outMin) / ((inMax - inMin) | 0)) + outMin) | 0;
  }
  /**
   * The next random number, from 0 to 2^31-1. An Uno gives the same row of numbers after every
   * reset, until randomSeed() is called. An ESP32 has a real source of randomness.
   */
  nextRandom() {
    if (this.wide && !this.seeded) return Math.floor(Math.random() * 2147483648);
    return (this.lastRandom = shuffle(this.lastRandom));
  }
  random(a, b) {
    if (a === undefined) return this.nextRandom();
    if (b === undefined) return a ? this.nextRandom() % Math.abs(a) : 0;
    if (a >= b) return a;
    return (a + (this.nextRandom() % ((b - a) >>> 0))) | 0;
  }
  randomSeed(seed) {
    if (!seed) return;
    this.lastRandom = seed;
    this.seeded = true;
  }
  rand() {
    this.lastRand = shuffle(this.lastRand);
    return this.wide ? this.lastRand : this.lastRand & 32767;
  }
  srand(seed) {
    this.lastRand = seed;
  }
  esp_random() {
    return Math.floor(Math.random() * 4294967296);
  }
  labs(x) {
    return Math.abs(x) | 0;
  }
  /** Halves go away from zero. */
  round(x) {
    return x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5);
  }
  fmod(a, b) {
    return a % b;
  }
  isinf(x) {
    return x === Infinity || x === -Infinity;
  }

  // ---------- small additions to cpp/memory.js and cpp/text.js

  /** p[k] = one byte */
  poke(p, k, byte) {
    if (p instanceof Ptr && k + p.i < p.a.length) p.a[p.i + k] = byte;
  }
  strupr(p) {
    return this.strcase(p, true);
  }
  strlwr(p) {
    return this.strcase(p, false);
  }
  strtoul(p, end, base) {
    return this.strtol(p, end, base, true);
  }
  /** qsort(): compare(a, b) is a function of the sketch, so sorting may take a while. */
  *qsort(base, n, size, compare) {
    if (base === null || n < 2) return;
    const numbers = base instanceof Ptr;
    const at = (k) => (numbers ? base.a[base.i + k] : this.omove(base, k));
    const list = Array.from({ length: n }, (_, k) => {
      const x = at(k);
      return numbers ? new Ptr(base.a.buffer ? base.a.constructor.of(x) : [x], 0) : new x.constructor().$set(x);
    });
    const sort = function* (part) {
      if (part.length < 2) return part;
      const half = part.length >> 1;
      const [a, b] = [yield* sort(part.slice(0, half)), yield* sort(part.slice(half))];
      const out = [];
      while (a.length && b.length) out.push((yield* compare(a[0], b[0])) <= 0 ? a.shift() : b.shift());
      return [...out, ...a, ...b];
    };
    (yield* sort(list)).forEach((x, k) => {
      if (numbers) base.a[base.i + k] = x.a[0];
      else at(k).$set(x);
    });
  }
}
Object.assign(VirtualUno.prototype, MEMORY, TEXT, RTOS);
