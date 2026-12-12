// Parts that talk to the Arduino with precise timing or a bus protocol.
// Each device gets ctx = { engine, part, el, netlist } and may implement frame().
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

class LCDI2C {
  constructor({ engine, part, el, netlist }) {
    Object.assign(this, { engine, part, el });
    const [sda, scl] = engine.board.type === 'esp32' ? [21, 22] : [18, 19];
    this.wired = netlist.arduinoPin(part.id, 'SDA') === sda && netlist.arduinoPin(part.id, 'SCL') === scl;
    this.address = Number(part.props.address ?? 0x27);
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
    engine.i2c.attach(this);
    el.characters = new Uint8Array(32).fill(32);
  }

  get present() {
    return this.wired && this.engine.isPowered(this.part.id);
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

/** Routes the sketch's I2C traffic (Wire library) to attached parts. */
export class I2CBus {
  constructor() {
    this.devices = [];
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
    if (!dev) return false;
    for (const b of bytes) dev.writeByte(b);
    return true;
  }
  read(addr, n) {
    const dev = this.find(addr);
    if (!dev) return [];
    return Array.from({ length: n }, () => dev.readByte());
  }
}

export const DEVICES = { servo: Servo, hcsr04: HCSR04, stepper: Stepper, lcd: LCDI2C };
