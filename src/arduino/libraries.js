// JavaScript versions of the Arduino libraries the kit uses. They talk to the board the way
// the real libraries do — Servo makes 20 ms pulses, LiquidCrystal_I2C sends the HD44780
// command bytes through the PCF8574 I2C backpack, Stepper energizes the coils in sequence —
// so the simulated parts react to the same signals as real ones.
import { Ptr } from './cpp/memory.js';

const US = 16;
const MS = 16000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- Servo

export class Servo {
  constructor($) {
    this.$ = $;
    this.pin = -1;
    this.us = 1500;
    this.min = 544;
    this.max = 2400;
    this.ev = null;
  }
  attach(pin, min = 544, max = 2400) {
    const $ = this.$;
    this.detach();
    this.pin = pin;
    this.min = min;
    this.max = max;
    $.pinMode(pin, 1);
    const pulse = () => {
      if (this.pin !== pin) return;
      $.setOutput(pin, 1);
      $.schedule(this.us * US, () => $.setOutput(pin, 0));
      this.ev = $.schedule(20000 * US, pulse);
    };
    this.ev = $.schedule(16, pulse);
    return 0;
  }
  detach() {
    if (this.pin < 0) return;
    if (this.ev) this.ev.dead = true;
    this.$.setOutput(this.pin, 0);
    this.pin = -1;
  }
  write(v) {
    if (v < 544) v = this.min + ((clamp(v, 0, 180) * (this.max - this.min)) / 180) | 0;
    this.writeMicroseconds(v);
  }
  writeMicroseconds(us) {
    this.us = clamp(us, this.min, this.max);
  }
  read() {
    return Math.round(((this.us + 1 - this.min) * 180) / (this.max - this.min)) | 0;
  }
  readMicroseconds() {
    return this.us;
  }
  attached() {
    return this.pin >= 0;
  }
  setPeriodHertz() {}
}

// ---------------------------------------------------------------- LiquidCrystal_I2C (Frank de Brabander 1.1.2)

const LCD = {
  CLEAR: 0x01, HOME: 0x02, ENTRYMODESET: 0x04, DISPLAYCONTROL: 0x08, CURSORSHIFT: 0x10, FUNCTIONSET: 0x20,
  SETCGRAM: 0x40, SETDDRAM: 0x80, ENTRYLEFT: 0x02, ENTRYSHIFTINC: 0x01, DISPLAYON: 0x04, CURSORON: 0x02,
  BLINKON: 0x01, DISPLAYMOVE: 0x08, MOVERIGHT: 0x04, TWOLINE: 0x08, BACKLIGHT: 0x08, EN: 0x04, RS: 0x01,
};

export class LiquidCrystal_I2C {
  constructor($, addr, cols, rows) {
    this.$ = $;
    this.addr = addr;
    this.cols = cols;
    this.rows = rows;
    this.bl = 0; // backlight off until backlight() is called
    this.func = 0;
    this.control = 0;
    this.mode = 0;
  }
  *init() {
    yield* this.begin();
  }
  *begin(cols, rows) {
    const $ = this.$;
    if (rows) [this.cols, this.rows] = [cols, rows];
    this.func = 0x00; // 4-bit mode, 1 line, 5x8 dots
    if (this.rows > 1) this.func |= LCD.TWOLINE;
    yield* $.delay(50); // the HD44780 needs 40 ms after power-up
    this.expanderWrite(this.bl);
    yield* $.delay(1000);
    // put the LCD into 4-bit mode (HD44780 datasheet, figure 24)
    this.write4bits(0x03 << 4);
    yield* $.delayMicroseconds(4500);
    this.write4bits(0x03 << 4);
    yield* $.delayMicroseconds(4500);
    this.write4bits(0x03 << 4);
    yield* $.delayMicroseconds(150);
    this.write4bits(0x02 << 4);
    this.command(LCD.FUNCTIONSET | this.func);
    this.control = LCD.DISPLAYON;
    this.display();
    this.clear();
    this.mode = LCD.ENTRYLEFT;
    this.command(LCD.ENTRYMODESET | this.mode);
    this.home();
  }
  clear() {
    this.command(LCD.CLEAR);
    this.$.now += 2000 * US;
  }
  home() {
    this.command(LCD.HOME);
    this.$.now += 2000 * US;
  }
  setCursor(col, row) {
    const offsets = [0x00, 0x40, 0x14, 0x54];
    if (row > this.rows - 1) row = this.rows - 1;
    this.command(LCD.SETDDRAM | ((col + offsets[row & 3]) & 0x7f));
  }
  noDisplay() {
    this.control &= ~LCD.DISPLAYON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  display() {
    this.control |= LCD.DISPLAYON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  noCursor() {
    this.control &= ~LCD.CURSORON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  cursor() {
    this.control |= LCD.CURSORON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  noBlink() {
    this.control &= ~LCD.BLINKON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  blink() {
    this.control |= LCD.BLINKON;
    this.command(LCD.DISPLAYCONTROL | this.control);
  }
  cursor_on() {
    this.cursor();
  }
  cursor_off() {
    this.noCursor();
  }
  blink_on() {
    this.blink();
  }
  blink_off() {
    this.noBlink();
  }
  scrollDisplayLeft() {
    this.command(LCD.CURSORSHIFT | LCD.DISPLAYMOVE);
  }
  scrollDisplayRight() {
    this.command(LCD.CURSORSHIFT | LCD.DISPLAYMOVE | LCD.MOVERIGHT);
  }
  leftToRight() {
    this.mode |= LCD.ENTRYLEFT;
    this.command(LCD.ENTRYMODESET | this.mode);
  }
  rightToLeft() {
    this.mode &= ~LCD.ENTRYLEFT;
    this.command(LCD.ENTRYMODESET | this.mode);
  }
  autoscroll() {
    this.mode |= LCD.ENTRYSHIFTINC;
    this.command(LCD.ENTRYMODESET | this.mode);
  }
  noAutoscroll() {
    this.mode &= ~LCD.ENTRYSHIFTINC;
    this.command(LCD.ENTRYMODESET | this.mode);
  }
  createChar(location, { a, i }) {
    location &= 7;
    this.command(LCD.SETCGRAM | (location << 3));
    for (let k = 0; k < 8; k++) this.write(a[i + k] ?? 0);
  }
  backlight() {
    this.bl = LCD.BACKLIGHT;
    this.expanderWrite(0);
  }
  noBacklight() {
    this.bl = 0;
    this.expanderWrite(0);
  }
  setBacklight(v) {
    if (v) this.backlight();
    else this.noBacklight();
  }
  /** print() and println(). The \r\n of println() shows up as two odd characters, like on a real LCD. */
  *out(s) {
    for (let k = 0; k < s.length; k++) this.write(s.charCodeAt(k));
    return s.length;
  }
  flush() {}
  availableForWrite() {
    return 0;
  }
  write(v) {
    this.send(v & 255, LCD.RS);
    return 1;
  }
  command(v) {
    this.send(v, 0);
  }
  send(value, mode) {
    this.write4bits((value & 0xf0) | mode);
    this.write4bits(((value << 4) & 0xf0) | mode);
  }
  write4bits(value) {
    this.expanderWrite(value);
    this.pulseEnable(value);
  }
  expanderWrite(data) {
    const w = this.$.Wire;
    w.beginTransmission(this.addr);
    w.write(data | this.bl);
    w.endTransmission();
  }
  pulseEnable(data) {
    this.expanderWrite(data | LCD.EN);
    this.$.now += 1 * US;
    this.expanderWrite(data & ~LCD.EN);
    this.$.now += 50 * US;
  }
}

// ---------------------------------------------------------------- DHT (Adafruit DHT sensor library)

export class DHT {
  constructor($, pin, type, count) {
    this.$ = $;
    this.pin = pin;
    this.type = type;
    this.lastRead = -Infinity;
    this.ok = false;
    this.t = NaN;
    this.h = NaN;
  }
  begin() {
    this.$.pinMode(this.pin, 2); // the library idles the data line with the pull-up on
  }
  *read(force = false) {
    const $ = this.$;
    if (!force && $.now - this.lastRead < 2000 * MS) return this.ok; // sensor allows one reading per 2 s
    this.lastRead = $.now;
    // start signal + 40 data bits: ~20 ms for a DHT11, ~5 ms for a DHT22
    yield* $.waitCycles((this.type === 11 ? 24 : 6) * MS);
    const s = $.env?.sensor('dht11', 'DATA', this.pin);
    if (!s || !s.powered) {
      this.ok = false;
      return false;
    }
    const t = clamp(Number(s.props.temperature), -40, 80);
    const h = clamp(Number(s.props.humidity), 0, 100);
    if (this.type === 11) {
      this.t = clamp(Math.round(t), 0, 50);
      this.h = clamp(Math.round(h), 20, 90);
    } else {
      this.t = Math.round(t * 10) / 10;
      this.h = Math.round(h * 10) / 10;
    }
    this.ok = true;
    return true;
  }
  *readTemperature(fahrenheit = false, force = false) {
    if (!(yield* this.read(force))) return NaN;
    return Math.fround(fahrenheit ? this.t * 1.8 + 32 : this.t);
  }
  *readHumidity(force = false) {
    if (!(yield* this.read(force))) return NaN;
    return Math.fround(this.h);
  }
  convertCtoF(c) {
    return Math.fround(c * 1.8 + 32);
  }
  convertFtoC(f) {
    return Math.fround((f - 32) * 0.55555);
  }
  *heatIndex(isFahrenheit = true) {
    const t = yield* this.readTemperature(isFahrenheit);
    return this.computeHeatIndex(t, yield* this.readHumidity(), isFahrenheit);
  }
  computeHeatIndex(t, h, isFahrenheit = true) {
    const T = isFahrenheit ? t : t * 1.8 + 32;
    let hi = 0.5 * (T + 61.0 + (T - 68.0) * 1.2 + h * 0.094);
    if (hi > 79) {
      hi = -42.379 + 2.04901523 * T + 10.14333127 * h - 0.22475541 * T * h - 0.00683783 * T * T - 0.05481717 * h * h +
        0.00122874 * T * T * h + 0.00085282 * T * h * h - 0.00000199 * T * T * h * h;
      if (h < 13 && T >= 80 && T <= 112) hi -= ((13 - h) * 0.25) * Math.sqrt((17 - Math.abs(T - 95)) * 0.05882);
      else if (h > 85 && T >= 80 && T <= 87) hi += ((h - 85) * 0.1) * ((87 - T) * 0.2);
    }
    return Math.fround(isFahrenheit ? hi : (hi - 32) * 0.55555);
  }
}

// ---------------------------------------------------------------- Stepper (Arduino Stepper 1.1.3)

export class Stepper {
  constructor($, steps, p1, p2, p3, p4) {
    this.$ = $;
    this.steps = steps;
    this.pins = p3 === undefined ? [p1, p2] : [p1, p2, p3, p4];
    this.stepNumber = 0;
    this.lastStep = 0;
    this.stepDelay = 0; // µs
    for (const p of this.pins) $.pinMode(p, 1);
  }
  setSpeed(rpm) {
    this.stepDelay = rpm > 0 ? Math.floor(60 * 1000 * 1000 / this.steps / rpm) : 0;
  }
  *step(n) {
    const $ = this.$;
    let left = Math.abs(n);
    const forward = n > 0;
    while (left > 0) {
      const due = this.lastStep + this.stepDelay * US;
      if ($.now < due) yield* $.waitCycles(due - $.now);
      this.lastStep = $.now;
      if (forward) {
        this.stepNumber++;
        if (this.stepNumber === this.steps) this.stepNumber = 0;
      } else {
        if (this.stepNumber === 0) this.stepNumber = this.steps;
        this.stepNumber--;
      }
      left--;
      this.stepMotor(this.stepNumber % 4);
      if ((($.now += 40) >= $.lim)) yield 0;
    }
  }
  stepMotor(s) {
    const four = ['1010', '0110', '0101', '1001'];
    const two = ['01', '11', '10', '00'];
    const pattern = this.pins.length === 4 ? four[s] : two[s];
    this.pins.forEach((p, i) => this.$.digitalWrite(p, pattern[i] === '1' ? 1 : 0));
  }
  version() {
    return 5;
  }
}

// ---------------------------------------------------------------- NewPing (HC-SR04)

const ROUNDTRIP_CM = 57;
const ROUNDTRIP_IN = 146;

export class NewPing {
  constructor($, trig, echo, maxCm = 500) {
    this.$ = $;
    this.trig = trig;
    this.echo = echo;
    this.maxCm = Math.min(maxCm, 500);
    $.pinMode(trig, 1);
    $.pinMode(echo, 0);
  }
  *ping(maxCm) {
    const $ = this.$;
    const max = Math.min(maxCm ?? this.maxCm, this.maxCm);
    const maxEcho = (max + 1) * ROUNDTRIP_CM + ROUNDTRIP_CM / 2;
    $.digitalWrite(this.trig, 0);
    yield* $.delayMicroseconds(4);
    $.digitalWrite(this.trig, 1);
    yield* $.delayMicroseconds(10);
    $.digitalWrite(this.trig, 0);
    if ($.read(this.echo)) return 0; // previous echo still in progress
    if (!(yield* $.waitLevel(this.echo, 1, $.now + 5800 * US))) return 0;
    const start = $.now;
    if (!(yield* $.waitLevel(this.echo, 0, start + maxEcho * US))) return 0;
    return Math.max(0, Math.round(($.now - start) / US) - 5);
  }
  *ping_cm(maxCm) {
    return this.convert_cm(yield* this.ping(maxCm));
  }
  *ping_in(maxCm) {
    return this.convert_in(yield* this.ping(maxCm));
  }
  *ping_median(it = 5, maxCm) {
    const $ = this.$;
    const got = [];
    for (let i = 0; i < it; i++) {
      const t0 = $.now;
      const us = yield* this.ping(maxCm);
      if (us) got.push(us);
      if (i < it - 1) {
        const wait = t0 + 29000 * US - $.now;
        if (wait > 0) yield* $.waitCycles(wait);
      }
    }
    if (!got.length) return 0;
    got.sort((a, b) => a - b);
    return got[got.length >> 1];
  }
  convert_cm(us) {
    return Math.max(Math.floor((us + ROUNDTRIP_CM / 2) / ROUNDTRIP_CM), us ? 1 : 0);
  }
  convert_in(us) {
    return Math.max(Math.floor((us + ROUNDTRIP_IN / 2) / ROUNDTRIP_IN), us ? 1 : 0);
  }
}

// ---------------------------------------------------------------- memory that stays without power

/** EEPROM.h: 1024 bytes on the Uno. On an ESP32 it is a copy in RAM that commit() writes to flash. */
export class EEPROMClass {
  constructor($, flash) {
    this.$ = $;
    this.flash = flash.eeprom;
    this.bytes = $.wide ? new Uint8Array(0) : this.flash.subarray(0, 1024);
  }
  begin(size) {
    this.bytes = this.flash.slice(0, size);
    return size > 0 && size <= this.flash.length;
  }
  commit() {
    if (!this.bytes.length) return false;
    this.flash.set(this.bytes);
    return true;
  }
  end() {
    if (!this.$.wide) return;
    this.commit();
    this.bytes = new Uint8Array(0);
  }
  length() {
    return this.bytes.length;
  }
  read(at) {
    return this.bytes[at] ?? (this.$.wide ? 0 : 255);
  }
  write(at, v) {
    if (!this.$.wide) this.$.now += 3400 * US; // writing one byte takes 3.4 ms
    if (at in this.bytes) this.bytes[at] = v;
  }
  update(at, v) {
    if (this.read(at) !== (v & 255)) this.write(at, v & 255);
    return v & 255;
  }
  /** EEPROM.get(at, x) for a number */
  getOne(at, kind) {
    const b = new Uint8Array(8);
    for (let k = 0; k < 8; k++) b[k] = this.read(at + k);
    return this.$.get(new DataView(b.buffer), 0, kind);
  }
  putOne(at, kind, v) {
    const b = new DataView(new ArrayBuffer(8));
    this.$.put(b, 0, kind, v);
    const size = { bool: 1, i8: 1, u8: 1, i16: 2, u16: 2, i64: 8, u64: 8, d: 8 }[kind] ?? 4;
    for (let k = 0; k < size; k++) this.update(at + k, b.getUint8(k));
  }
  /** …and for a struct or an array: p points to it */
  getAll(at, p, size) {
    this.$.memcpy(p, new Ptr(Uint8Array.from({ length: size }, (_, k) => this.read(at + k)), 0), size);
  }
  putAll(at, p, size) {
    const b = new Uint8Array(size);
    this.$.memcpy(new Ptr(b, 0), p, size);
    b.forEach((v, k) => this.update(at + k, v));
  }

  // the ESP32's library also reads and writes other types by name
  readBool = (at) => this.read(at) !== 0;
  readChar = (at) => this.getOne(at, 'i8');
  readShort = (at) => this.getOne(at, 'i16');
  readUShort = (at) => this.getOne(at, 'u16');
  readLong = (at) => this.getOne(at, 'i32');
  readULong = (at) => this.getOne(at, 'u32');
  readLong64 = (at) => this.getOne(at, 'i64');
  readULong64 = (at) => this.getOne(at, 'u64');
  readFloat = (at) => this.getOne(at, 'f');
  readDouble = (at) => this.getOne(at, 'd');
  readString(at) {
    let s = '';
    for (let k = at; k < this.bytes.length && this.bytes[k]; k++) s += String.fromCharCode(this.bytes[k]);
    return s;
  }
  readText(at, p, max) {
    const s = this.readString(at);
    if (at < 0 || at + max > this.bytes.length || s.length > max) return 0;
    this.$.puts(p, s);
    return s.length;
  }
  readBytes(at, p, max) {
    if (at < 0 || at + max > this.bytes.length) return 0;
    this.getAll(at, p, max);
    return max;
  }
  writeOne(at, kind, v, size) {
    if (at < 0 || at + size > this.bytes.length) return 0;
    this.putOne(at, kind, v);
    return size;
  }
  writeByte = (at, v) => this.writeOne(at, 'u8', v, 1);
  writeChar = (at, v) => this.writeOne(at, 'i8', v, 1);
  writeBool = (at, v) => this.writeOne(at, 'bool', v, 1);
  writeShort = (at, v) => this.writeOne(at, 'i16', v, 2);
  writeUShort = (at, v) => this.writeOne(at, 'u16', v, 2);
  writeLong = (at, v) => this.writeOne(at, 'i32', v, 4);
  writeULong = (at, v) => this.writeOne(at, 'u32', v, 4);
  writeLong64 = (at, v) => this.writeOne(at, 'i64', v, 8);
  writeULong64 = (at, v) => this.writeOne(at, 'u64', v, 8);
  writeFloat = (at, v) => this.writeOne(at, 'f', v, 4);
  writeDouble = (at, v) => this.writeOne(at, 'd', v, 8);
  writeString(at, s) {
    if (at < 0 || at + s.length >= this.bytes.length) return 0;
    for (let k = 0; k <= s.length; k++) this.bytes[at + k] = s.charCodeAt(k) || 0;
    return s.length;
  }
  writeBytes(at, p, size) {
    if (at < 0 || at + size > this.bytes.length) return 0;
    this.putAll(at, p, size);
    return size;
  }
}

/** Preferences.h: named values in the flash of an ESP32. */
export class Preferences {
  constructor($) {
    this.$ = $;
    this.space = null;
    this.readOnly = false;
  }
  begin(name, readOnly = false) {
    const { nvs } = this.$;
    if (this.space || !name || name.length > 15) return false;
    if (!nvs.has(name)) {
      if (readOnly) return false;
      nvs.set(name, new Map());
    }
    this.space = nvs.get(name);
    this.readOnly = readOnly;
    return true;
  }
  end() {
    this.space = null;
  }
  clear() {
    if (!this.space || this.readOnly) return false;
    this.space.clear();
    return true;
  }
  remove(key) {
    return !!this.space && !this.readOnly && this.space.delete(key);
  }
  isKey(key) {
    return !!this.space?.has(key);
  }
  freeEntries() {
    return this.space ? 630 - this.space.size : 0;
  }
  put(key, v, size) {
    if (!this.space || this.readOnly || !key || key.length > 15) return 0;
    this.space.set(key, v);
    return size;
  }
  put1(key, v) {
    return this.put(key, v, 1);
  }
  put2(key, v) {
    return this.put(key, v, 2);
  }
  put4(key, v) {
    return this.put(key, v, 4);
  }
  put8(key, v) {
    return this.put(key, v, 8);
  }
  putText(key, v) {
    return this.put(key, v, v.length);
  }
  putBytes(key, p, n) {
    const b = new Uint8Array(n);
    this.$.memcpy(new Ptr(b, 0), p, n);
    return this.put(key, b, n);
  }
  get(key, type, other) {
    const v = this.space?.get(key);
    return typeof v === type ? v : other;
  }
  getNumber(key, other = 0) {
    return this.get(key, 'number', other);
  }
  getFloat(key, other = NaN) {
    return this.get(key, 'number', other);
  }
  getFlag(key, other = false) {
    return this.get(key, 'boolean', other);
  }
  getText(key, other = '') {
    return this.get(key, 'string', other);
  }
  getBytes(key, p, n) {
    const b = this.get(key, 'object', null);
    if (!b || b.length > n) return 0;
    this.$.memcpy(p, new Ptr(b, 0), b.length);
    return b.length;
  }
  getBytesLength(key) {
    return this.get(key, 'object', null)?.length ?? 0;
  }
}

/** ESP.getFreeHeap(), ESP.restart()… of an ESP32 DevKit */
export class EspClass {
  constructor($) {
    this.$ = $;
  }
  getChipModel = () => 'ESP32-D0WD-V3';
  getChipRevision = () => 301;
  getChipCores = () => 2;
  getCpuFreqMHz = () => 240;
  getHeapSize = () => 344968;
  getFreeHeap = () => 318220 - (this.$.program.memory?.used ?? 0);
  getMinFreeHeap = () => 312564 - (this.$.program.memory?.used ?? 0);
  getMaxAllocHeap = () => 110580;
  getFlashChipSize = () => 4194304;
  getFlashChipSpeed = () => 80000000;
  getSketchSize = () => 300368;
  getFreeSketchSpace = () => 1310720;
  getEfuseMac = () => 0xa4cf12784524;
  getSdkVersion = () => 'v5.5.1';
  getCycleCount = () => Math.floor(this.$.now * 15) >>> 0; // 240 MHz
  getPsramSize = () => 0;
  getFreePsram = () => 0;
  *restart() {
    yield* this.$.restart();
  }
  *deepSleep(us) {
    yield* this.$.deepSleepFor(us);
  }
}

/** Ticker.h: calls a function of the sketch every so often, or once. */
export class Ticker {
  constructor($) {
    this.$ = $;
    this.ev = null;
  }
  start(us, again, fn) {
    this.detach();
    Object.assign(this, { us, again, fn });
    this.ev = this.$.later(Math.max(50, us) * US, () => {
      this.ev = null;
      if (again) this.start(us, true, fn);
      this.$.runIsr(fn);
    });
  }
  attach(seconds, fn) {
    this.start(seconds * 1e6, true, fn);
  }
  attach_ms(ms, fn) {
    this.start(ms * 1000, true, fn);
  }
  attach_us(us, fn) {
    this.start(us, true, fn);
  }
  once(seconds, fn) {
    this.start(seconds * 1e6, false, fn);
  }
  once_ms(ms, fn) {
    this.start(ms * 1000, false, fn);
  }
  once_us(us, fn) {
    this.start(us, false, fn);
  }
  restart(seconds) {
    this.restart_us(seconds * 1e6);
  }
  restart_ms(ms) {
    this.restart_us(ms * 1000);
  }
  restart_us(us) {
    if (this.fn) this.start(us, this.again, this.fn);
  }
  detach() {
    if (this.ev) this.ev.dead = true;
    this.ev = null;
  }
  active() {
    return this.ev !== null;
  }
}

export const LIBS = { Servo, LiquidCrystal_I2C, DHT, Stepper, NewPing, EEPROMClass, Preferences, EspClass, Ticker };
