// JavaScript versions of the Arduino libraries the kit uses. They talk to the board the way
// the real libraries do — Servo makes 20 ms pulses, LiquidCrystal_I2C sends the HD44780
// command bytes through the PCF8574 I2C backpack, Stepper energizes the coils in sequence —
// so the simulated parts react to the same signals as real ones.
import { fmt } from './runtime.js';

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
  *begin() {
    const $ = this.$;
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
  createChar(location, charmap) {
    location &= 7;
    this.command(LCD.SETCGRAM | (location << 3));
    for (let i = 0; i < 8; i++) this.write(charmap[i] ?? 0);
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
  print(v, tag, arg) {
    const s = fmt(v, tag, arg);
    for (let i = 0; i < s.length; i++) this.write(s.charCodeAt(i) & 255);
    return s.length;
  }
  println(v, tag, arg) {
    // like the real library, this sends \r\n — which shows up as two odd characters on an LCD
    return (tag ? this.print(v, tag, arg) : 0) + this.print('\r\n', 's');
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

export const LIBS = { Servo, LiquidCrystal_I2C, DHT, Stepper, NewPing };
