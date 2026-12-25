// Parts that talk to the Arduino with precise timing or a bus protocol.
// Each device gets ctx = { engine, part, el, netlist, state } and may have frame() (on every picture)
// and interact(key, value) (somebody used the part).
import { PinState } from '../arduino/runtime.js';
import { fontA00 } from '@wokwi/elements/dist/esm/lcd1602-font-a00.js';

const US = 16; // CPU cycles per microsecond at 16 MHz
const { High, Low } = PinState;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- Servo (pulse width → angle)

class Servo {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    this.angle = 0;
    this.rise = null;
    const pin = netlist.arduinoPin(part.id, 'PWM');
    if (pin === null) return;
    engine.onPin(pin, (mode, prev) => {
      const now = engine.cycles;
      if (mode === High) this.rise = now;
      else if (prev === High && this.rise !== null) {
        const us = (now - this.rise) / US;
        if (us >= 400 && us <= 2700) this.angle = clamp(((us - 544) / (2400 - 544)) * 180, 0, 180);
      }
    });
  }
  frame() {
    if (this.engine.isPowered(this.part.id)) this.el.angle = this.angle;
  }
}

// ---------------------------------------------------------------- HC-SR04 ultrasonic

class HCSR04 {
  constructor({ engine, part, netlist }) {
    Object.assign(this, { engine, part });
    this.busy = false;
    const trig = netlist.arduinoPin(part.id, 'TRIG');
    const echo = netlist.arduinoPin(part.id, 'ECHO');
    if (echo !== null) {
      engine.claimPin(echo);
      engine.setInput(echo, false);
    }
    if (trig === null || echo === null) return;
    engine.onPin(trig, (mode, prev) => {
      const now = engine.cycles;
      if (mode === High) this.rise = now;
      else if (prev === High && now - this.rise >= 8 * US && !this.busy && engine.isPowered(part.id)) {
        this.busy = true;
        const d = part.props.distance;
        const echoUs = d > 400 ? 38000 : d * 58.3;
        engine.schedule(250 * US, () => {
          engine.setInput(echo, true);
          engine.schedule(echoUs * US, () => {
            engine.setInput(echo, false);
            this.busy = false;
          });
        });
      }
    });
  }
}

// ---------------------------------------------------------------- PIR motion sensor

class PIR {
  constructor({ engine, part, state }) {
    Object.assign(this, { engine, part, state });
    state.motion = false;
  }
  /** Something moves: OUT is HIGH for a few seconds, and longer if it goes on moving. */
  interact(key) {
    const { engine, state, part } = this;
    if (key !== 'move' || !engine.isPowered(part.id)) return;
    const time = part.props.hold * 1000 * 1000 * US;
    const end = (this.end = engine.cycles + time);
    state.motion = true;
    engine.schedule(time, () => {
      if (this.end !== end) return;
      state.motion = false;
      engine.invalidate();
    });
  }
}

// ---------------------------------------------------------------- IR remote and receiver

/** The signal of a key, in µs: light, dark, light… The remote sends each byte with the lowest bit first, and then again upside down. */
function necSignal(address, command) {
  const times = [9000, 4500];
  for (const byte of [address, ~address, command, ~command]) for (let i = 0; i < 8; i++) times.push(562.5, (byte >> i) & 1 ? 1687.5 : 562.5);
  return [...times, 562.5];
}
const NEC_STILL_HELD = [9000, 2250, 562.5];
const lasts = (times) => times.reduce((sum, t) => sum + t * US, 0);
const GLOW = 80_000 * US; // the parts shine a little longer than the signal, so it can be seen

class IRRemote {
  constructor({ engine, part, el }) {
    Object.assign(this, { engine, part, el });
    this.held = null;
    this.waiting = []; // keys that were pressed while a signal was on its way
    this.busy = false;
    this.end = -Infinity;
  }
  /** code: the key that is pressed now, or null */
  interact(name, code) {
    if (name !== 'key') return;
    this.held = code === null ? null : { code };
    if (this.held && this.waiting.length < 3) this.waiting.push(this.held);
    this.next();
  }
  next() {
    if (this.busy || !this.waiting.length) return;
    this.busy = true;
    const key = this.waiting.shift();
    // after a shorter break the receiver would think that the key is still held
    this.engine.schedule(Math.max(0, this.end + 75_000 * US - this.engine.cycles), () => this.send(key, necSignal(0, key.code)));
  }
  send(key, times) {
    const { engine } = this;
    this.end = engine.cycles + lasts(times);
    engine.infrared.send(times);
    engine.schedule(110_000 * US, () => {
      if (this.held === key) return this.send(key, NEC_STILL_HELD);
      this.busy = false;
      this.next();
    });
  }
  frame() {
    this.el.classList.toggle('infrared', this.engine.cycles < this.end + GLOW);
  }
}

class IRReceiver {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    const nets = netlist.reach(part.id, 'DAT');
    this.pins = engine.board.pins.map(([pin]) => pin).filter((pin) => nets.has(engine.pinNets[pin]));
    this.end = -Infinity;
    engine.infrared.receivers.push(this);
  }
  get powered() {
    return this.engine.isPowered(this.part.id);
  }
  /** DAT is LOW while there is light, and HIGH the rest of the time. */
  receive(times) {
    const { engine, pins } = this;
    if (!this.powered || engine.cycles < this.end) return;
    let at = 0;
    [...times, 0].forEach((time, i) => {
      engine.schedule(Math.round(at), () => pins.forEach((pin) => engine.setInput(pin, i % 2 === 1)));
      at += time * US;
    });
    this.end = engine.cycles + at;
    for (const pin of pins) engine.claimPin(pin);
    engine.schedule(Math.round(at) + 1, () => pins.forEach((pin) => engine.freePin(pin)));
  }
  frame() {
    this.el.classList.toggle('infrared', this.engine.cycles < this.end + GLOW);
  }
}

/** Brings the light of the remotes to the receivers. */
export class InfraredBus {
  constructor(engine) {
    this.engine = engine;
    this.receivers = [];
    this.sent = -Infinity; // when a remote was used
  }
  send(times) {
    this.sent = this.engine.cycles;
    for (const r of this.receivers) r.receive(times);
  }
}

// ---------------------------------------------------------------- 28BYJ-48 + ULN2003

// Coil pattern (IN1..IN4) -> position in the 8-step half-step sequence
const PHASE = { 1000: 0, 1100: 1, '0100': 2, '0110': 3, '0010': 4, '0011': 5, '0001': 6, 1001: 7 };
const HALF_STEPS_PER_REV = 4096;

class Stepper {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    this.angle = 0;
    this.last = null;
    this.coils = [0, 0, 0, 0];
    this.pins = ['IN1', 'IN2', 'IN3', 'IN4'].map((n) => netlist.arduinoPin(part.id, n));
    for (const p of this.pins) if (p !== null) engine.onPin(p, () => this.update());
  }

  update() {
    this.coils = this.pins.map((p) => (p !== null && this.engine.mode(p) === High ? 1 : 0));
    const pos = PHASE[this.coils.join('')];
    if (pos === undefined || !this.engine.isPowered(this.part.id)) return;
    if (this.last !== null) {
      let d = (pos - this.last + 8) % 8;
      if (d > 4) d -= 8;
      if (Math.abs(d) < 4) this.angle += (d * 360) / HALF_STEPS_PER_REV;
    }
    this.last = pos;
  }

  frame() {
    this.el.setState({ angle: this.angle, coils: this.coils, powered: this.engine.isPowered(this.part.id) });
  }
}

// ---------------------------------------------------------------- LCD 16x2 with PCF8574 I2C backpack

/** A part that the Wire library talks to, by its address. */
class I2CPart {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    this.pins = ['SDA', 'SCL'].map((name) => netlist.arduinoPin(part.id, name));
    this.address = Number(part.props.address);
    engine.i2c.attach(this);
  }
  /** Is it there for the board: wired to the right pins, and with power? */
  get present() {
    const [sda, scl] = this.engine.i2c.pins;
    return this.pins[0] === sda && this.pins[1] === scl && this.engine.isPowered(this.part.id);
  }
  /** A new message begins. */
  start() {}
}

class LCDI2C extends I2CPart {
  constructor(ctx) {
    super(ctx);
    this.ddram = new Uint8Array(128).fill(32);
    this.cgram = new Uint8Array(64);
    this.addr = 0;
    this.cgAddr = 0;
    this.toCgram = false;
    this.increment = true;
    this.shift = 0;
    this.displayOn = false;
    this.cursor = false;
    this.blink = false;
    this.backlight = false;
    this.eightBit = true;
    this.high = null;
    this.prevEn = false;
    this.port = 0;
    this.dirty = true;
    this.fontDirty = false;
    ctx.el.characters = new Uint8Array(32).fill(32);
  }

  // PCF8574: P0=RS P1=RW P2=EN P3=backlight P4..P7=D4..D7
  writeByte(v) {
    this.port = v;
    const en = !!(v & 4);
    this.backlight = !!(v & 8);
    if (this.prevEn && !en && !(v & 2)) this.nibble(v >> 4, !!(v & 1));
    this.prevEn = en;
    this.dirty = true;
  }

  readByte() {
    return this.port;
  }

  nibble(n, rs) {
    if (this.eightBit) return this.exec(n << 4, rs);
    if (this.high === null) this.high = n;
    else {
      const b = (this.high << 4) | n;
      this.high = null;
      this.exec(b, rs);
    }
  }

  exec(b, rs) {
    if (rs) return this.data(b);
    if (b & 0x80) {
      this.addr = b & 0x7f;
      this.toCgram = false;
    } else if (b & 0x40) {
      this.cgAddr = b & 0x3f;
      this.toCgram = true;
    } else if (b & 0x20) {
      this.eightBit = !!(b & 0x10);
      this.high = null;
    } else if (b & 0x10) {
      const right = !!(b & 4);
      if (b & 8) this.shift += right ? -1 : 1; // display shift
      else this.move(right);
    } else if (b & 0x08) {
      this.displayOn = !!(b & 4);
      this.cursor = !!(b & 2);
      this.blink = !!(b & 1);
    } else if (b & 0x04) {
      this.increment = !!(b & 2);
    } else if (b & 0x02) {
      this.addr = 0;
      this.shift = 0;
    } else if (b & 0x01) {
      this.ddram.fill(32);
      this.addr = 0;
      this.shift = 0;
      this.increment = true;
    }
  }

  move(right) {
    if (right) {
      this.addr++;
      if (this.addr === 0x28) this.addr = 0x40;
      else if (this.addr >= 0x68) this.addr = 0;
    } else {
      this.addr--;
      if (this.addr < 0) this.addr = 0x67;
      else if (this.addr === 0x3f) this.addr = 0x27;
    }
  }

  data(b) {
    if (this.toCgram) {
      this.cgram[this.cgAddr] = b & 0x1f;
      this.cgAddr = (this.cgAddr + 1) & 0x3f;
      this.fontDirty = true;
    } else {
      this.ddram[this.addr] = b;
      this.move(this.increment);
    }
  }

  frame() {
    const on = this.present;
    if (!this.dirty && on === this.wasOn) return;
    this.wasOn = on;
    this.dirty = false;
    const chars = new Uint8Array(32).fill(32);
    if (on && this.displayOn) {
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 16; col++) {
          const a = (((col + this.shift) % 40) + 40) % 40;
          chars[row * 16 + col] = this.ddram[row * 0x40 + a];
        }
      }
    }
    if (this.fontDirty) {
      const font = new Uint8Array(fontA00);
      for (let c = 0; c < 8; c++) {
        for (let r = 0; r < 8; r++) {
          font[c * 8 + r] = this.cgram[c * 8 + r];
          font[(c + 8) * 8 + r] = this.cgram[c * 8 + r];
        }
      }
      this.el.font = font;
      this.fontDirty = false;
    }
    this.el.characters = chars;
    this.el.backlight = on && this.backlight;
    const row = this.addr >= 0x40 ? 1 : 0;
    this.el.cursorX = (this.addr & 0x3f) - this.shift;
    this.el.cursorY = row;
    this.el.cursor = on && this.displayOn && this.cursor;
    this.el.blink = on && this.displayOn && this.blink;
  }
}

// ---------------------------------------------------------------- OLED display (SSD1306) on I2C

/** How many bytes follow a command. */
const MORE = {
  0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0x81: 1, 0x8d: 1, 0xa3: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1,
};
const REFRESH = 88; // pictures a second
const SCROLL_PICTURES = [5, 64, 128, 256, 3, 4, 25, 2]; // for one step, by the speed in the command

class SSD1306 extends I2CPart {
  constructor(ctx) {
    super(ctx);
    this.ram = new Uint8Array(1024); // 8 pages of 128 columns; a byte is 8 dots, the lowest bit on top
    this.dots = new Uint8Array(128 * 64);
    Object.assign(this, {
      mode: 2, cols: [0, 127], pages: [0, 7], col: 0, page: 0, // where the next byte goes
      startLine: 0, rows: 63, offset: 0, mirrorX: false, mirrorY: false, layout: 0x12,
      on: false, pump: false, allOn: false, invert: false, contrast: 0x7f,
      scroll: null, scrolling: false, rise: 0, area: [0, 64],
      wait: null, // the command that still needs bytes: [command, …]
      dirty: true,
    });
  }

  start() {
    this.control = true;
  }
  writeByte(b) {
    if (this.control) {
      this.isData = !!(b & 0x40);
      this.single = !!(b & 0x80); // only one byte until the next control byte
      this.control = false;
      return;
    }
    if (this.isData) this.store(b);
    else this.command(b);
    if (this.single) this.control = true;
  }
  readByte() {
    return this.on ? 0 : 0x40;
  }

  store(b) {
    this.roll();
    this.ram[this.page * 128 + (this.mirrorX ? this.col : 127 - this.col)] = b;
    this.dirty = true;
    const next = (key, [from, to], limit) => {
      if (this[key] !== to) this[key] = (this[key] + 1) % limit;
      else this[key] = from;
      return this[key] === from;
    };
    if (this.mode === 0) {
      if (next('col', this.cols, 128)) next('page', this.pages, 8);
    } else if (this.mode === 1) {
      if (next('page', this.pages, 8)) next('col', this.cols, 128);
    } else this.col = (this.col + 1) % 128;
  }

  command(b) {
    if (!this.wait) {
      if (MORE[b]) {
        this.wait = [b];
        return;
      }
      this.run(b, []);
    } else {
      this.wait.push(b);
      if (this.wait.length <= MORE[this.wait[0]]) return;
      const [c, ...args] = this.wait;
      this.wait = null;
      this.run(c, args);
    }
    this.dirty = true;
  }
  run(c, a) {
    if (c < 0x10) this.col = (this.col & 0xf0) | c;
    else if (c < 0x20) this.col = ((c & 7) << 4) | (this.col & 15);
    else if (c >= 0x40 && c < 0x80) this.startLine = c & 63;
    else if (c >= 0xb0 && c < 0xb8) this.page = c & 7;
    else switch (c) {
      case 0x20: this.mode = a[0] & 3; break;
      case 0x21:
        this.cols = [a[0] & 127, a[1] & 127];
        this.col = this.cols[0];
        break;
      case 0x22:
        this.pages = [a[0] & 7, a[1] & 7];
        this.page = this.pages[0];
        break;
      case 0x26: case 0x27: this.scroll = { step: c === 0x26 ? 1 : -1, pages: [a[1] & 7, a[3] & 7], speed: a[2] & 7, up: 0 }; break;
      case 0x29: case 0x2a: this.scroll = { step: c === 0x29 ? 1 : -1, pages: [a[1] & 7, a[3] & 7], speed: a[2] & 7, up: a[4] & 63 }; break;
      case 0xa3: this.area = [a[0] & 63, a[1] & 127]; break;
      case 0x2e: case 0x2f:
        this.roll();
        this.scrolling = c === 0x2f && !!this.scroll;
        this.rolled = this.engine.cycles;
        if (!this.scrolling) this.rise = 0;
        break;
      case 0x81: this.contrast = a[0]; break;
      case 0x8d: this.pump = !!(a[0] & 4); break;
      case 0xa0: case 0xa1: this.mirrorX = c === 0xa1; break;
      case 0xa4: case 0xa5: this.allOn = c === 0xa5; break;
      case 0xa6: case 0xa7: this.invert = c === 0xa7; break;
      case 0xa8: this.rows = Math.max(15, a[0] & 63); break;
      case 0xae: case 0xaf: this.on = c === 0xaf; break;
      case 0xc0: case 0xc8: this.mirrorY = c === 0xc8; break;
      case 0xd3: this.offset = a[0] & 63; break;
      case 0xda: this.layout = a[0]; break;
    }
  }

  /** Moves the picture along, as far as the time since the last look says. */
  roll() {
    if (!this.scrolling) return;
    const { step, pages: [from, to], speed, up } = this.scroll;
    const each = (SCROLL_PICTURES[speed] / REFRESH) * 1e6 * US;
    const n = Math.floor((this.engine.cycles - this.rolled) / each);
    if (n < 1) return;
    this.rolled += n * each;
    this.dirty = true;
    const by = (((step * n) % 128) + 128) % 128;
    for (let p = from; p <= to; p++) {
      const row = this.ram.slice(p * 128, p * 128 + 128);
      for (let x = 0; x < 128; x++) this.ram[p * 128 + ((x + by) % 128)] = row[x];
    }
    if (up && this.area[1]) this.rise = (this.rise + up * n) % this.area[1];
  }

  /** Where the glass shows row r, counted from the top. It is wired for 64 rows; other settings show gaps. */
  lineOf(r) {
    const s = this.mirrorY ? this.rows - r : r;
    let wire = this.layout & 0x10 ? (s & 1 ? 32 : 0) + (s >> 1) : s;
    if (this.layout & 0x20) wire ^= 32;
    return 63 - (wire < 32 ? 2 * wire : 2 * (wire - 32) + 1);
  }

  frame() {
    this.roll();
    const lit = this.present && this.on && this.pump;
    if (!this.dirty && lit === this.wasLit) return;
    this.wasLit = lit;
    this.dirty = false;
    const { ram, dots } = this;
    dots.fill(0);
    const [top, height] = this.area;
    if (lit) for (let r = 0; r <= this.rows; r++) {
      const moved = this.rise && r >= top && r < top + height ? top + ((r - top + this.rise) % height) : r;
      const from = (moved + this.startLine + this.offset) & 63;
      const at = this.lineOf(r) * 128;
      for (let x = 0; x < 128; x++) dots[at + x] = this.allOn || ((ram[(from >> 3) * 128 + x] >> (from & 7)) & 1) !== +this.invert ? 1 : 0;
    }
    this.el.show(dots, 0.35 + (0.65 * this.contrast) / 255);
  }
}

// ---------------------------------------------------------------- NeoPixels (WS2812B)

class Pixels {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    this.inputs = netlist.reach(part.id, 'DIN');
    this.output = netlist.net(part.id, 'DOUT');
    this.colors = new Uint8Array(3 * part.props.count);
    engine.pixels.strips.push(this);
  }
  get powered() {
    return this.engine.isPowered(this.part.id);
  }
  /** Every LED keeps the first three bytes it gets, green first, and hands on the rest. Gives back what is left over at DOUT. */
  take(bytes) {
    const { colors } = this;
    for (let i = 0; i < colors.length && i + 2 < bytes.length; i += 3) [colors[i + 1], colors[i], colors[i + 2]] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    this.dirty = true;
    return bytes.subarray(colors.length);
  }
  frame() {
    if (!this.powered) {
      if (!this.colors.some(Boolean)) return;
      this.colors.fill(0);
    } else if (!this.dirty) return;
    this.dirty = false;
    this.el.show(this.colors);
  }
  /** About how much current it takes, in mA: 16 for each colour at full light, and 1 for the chip in each LED. */
  get current() {
    return this.powered ? this.colors.reduce((sum, v) => sum + (v / 255) * 16, this.colors.length / 3) : 0;
  }
}

/** Brings the colours that a sketch sends to the strips on that pin. */
export class PixelBus {
  constructor(engine) {
    this.engine = engine;
    this.strips = [];
    this.deaf = new Map(); // pins with colours that no strip shows → is the pin an output?
  }
  /** bytes: null when the pin isn't an output */
  send(pin, bytes) {
    if (bytes && this.pass(this.engine.pinNets[pin], bytes, new Set())) this.deaf.delete(pin);
    else this.deaf.set(pin, !!bytes);
  }
  pass(net, bytes, had) {
    let heard = false;
    for (const s of this.strips) {
      if (had.has(s) || !s.inputs.has(net) || !s.powered) continue;
      had.add(s);
      heard = true;
      const rest = s.take(bytes);
      if (rest.length) this.pass(s.output, rest, had);
    }
    return heard;
  }
}

/** Routes the sketch's I2C traffic (Wire library) to attached parts. */
export class I2CBus {
  constructor(engine) {
    this.engine = engine;
    this.devices = [];
    this.silent = new Set(); // addresses that the sketch writes to, but nothing answers
  }
  /** SDA and SCL. An ESP32 can use other pins: Wire.begin(sda, scl). */
  get pins() {
    return this.engine.mcu.Wire.pins ?? (this.engine.board.type === 'esp32' ? [21, 22] : [18, 19]);
  }
  attach(dev) {
    this.devices.push(dev);
  }
  find(addr) {
    return this.devices.find((d) => d.address === addr && d.present) ?? null;
  }
  /** Returns false (NACK) when nothing answers at addr. */
  transmit(addr, bytes) {
    const dev = this.find(addr);
    if (!dev) {
      if (bytes.length) this.silent.add(addr); // without bytes it is only a search
      return false;
    }
    this.silent.delete(addr);
    dev.start();
    for (const b of bytes) dev.writeByte(b);
    return true;
  }
  read(addr, n) {
    const dev = this.find(addr);
    if (!dev) return [];
    return Array.from({ length: n }, () => dev.readByte());
  }
}

export const DEVICES = { servo: Servo, hcsr04: HCSR04, pir: PIR, stepper: Stepper, lcd: LCDI2C, oled: SSD1306, pixels: Pixels, irRemote: IRRemote, irReceiver: IRReceiver };
