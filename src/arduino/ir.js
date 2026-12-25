// The part of the IRremote library that listens. On a real board a timer looks at the pin of the IR
// receiver every 50 µs, and writes down how long the light was there and how long it wasn't. Here
// that happens only when the pin changes, and gives the same numbers. The rest of the library is C++
// (cpp/libs/irremote.js) and works with what is written down in its irparams.
//
// What disturbs the receiving on a real board disturbs it here too, and trouble says what it was.

const US = 16;
const TICK = 50 * US;
// StateForISR of the library
const IDLE = 0; // a signal can begin after a long enough break
const MARK = 1; // light
const SPACE = 2; // a break between two flashes
const STOP = 3; // a whole signal is written down, and waits until the sketch calls resume()

export class IrInput {
  constructor(mcu) {
    this.mcu = mcu;
    this.listeners = new Map(); // irparams of an IRrecv object → what we know about it
    this.led = -1; // the LED that shows the signals (ENABLE_LED_FEEDBACK)
    this.missed = 0; // looks at the pin that didn't happen, because the interrupts were off
    this.blind = false;
    this.trouble = {}; // what went wrong → when (timer: what has taken the timer away); old: a sketch for version 2 of the library
  }
  /** The number of looks at the pin until now. */
  get ticks() {
    return Math.floor(this.mcu.time / TICK) - this.missed;
  }

  // ---------- called by the library

  /** p: the irparams; gap: a break of more looks than this ends a signal; size: of the list; more: looks to add to the break */
  start(p, pin, gap, size, more, own) {
    let l = this.listeners.get(p);
    if (!l) this.listeners.set(p, (l = { p, count: 0, on: false, since: 0, seen: false }));
    if (own) this.trouble.old ??= this.mcu.time;
    this.trouble.timer = null;
    if (l.on) this.halt(l);
    const level = this.mcu.input[pin];
    Object.assign(l, { pin, gap, size, on: true, level, zero: this.ticks - Math.min(65535, l.count + more) });
    if (!level || p.f_StateForISR === MARK) this.change(l, level);
    else if (p.f_StateForISR === SPACE) this.waitForEnd(l);
    this.show();
  }
  stop(p) {
    const l = this.listeners.get(p);
    if (l?.on) this.halt(l);
  }
  halt(l) {
    l.count = Math.min(65535, this.ticks - l.zero);
    l.on = false;
    if (l.end) l.end.dead = true;
  }
  /** decode() has looked at the signal */
  seen(p) {
    const l = this.listeners.get(p);
    if (l) l.seen = true;
  }
  /** The times as version 2 of the library gave them: rawbuf of the results */
  raw(p) {
    const list = Uint16Array.from(p.f_rawbuf);
    list[0] = p.f_initialGapTicks;
    this.trouble.old ??= this.mcu.time;
    return this.mcu.p(list);
  }
  setLed(pin) {
    this.led = pin;
    this.show();
  }

  // ---------- called by the board

  edge(pin, level) {
    if (this.blind) return;
    for (const l of this.listeners.values()) if (l.on && l.pin === pin) this.change(l, level);
    this.show();
  }
  /** The light went on (level 0) or off (1). */
  change(l, level) {
    const { p } = l;
    const now = this.ticks;
    const count = Math.min(65535, now - l.zero);
    const state = p.f_StateForISR;
    l.level = level;
    l.zero = now;
    if (l.end) l.end.dead = true;
    if (level) {
      if (state === MARK) {
        this.note(l, count);
        p.f_StateForISR = SPACE;
        this.waitForEnd(l);
      } else l.zero--; // until now it was set back to 0 with every look
    } else if (state === IDLE) {
      if (count <= l.gap) return;
      Object.assign(p, { f_OverflowFlag: 0, f_initialGapTicks: count, f_rawlen: 1, f_StateForISR: MARK });
    } else if (state === SPACE) {
      this.note(l, count);
      p.f_StateForISR = MARK;
    } else if (state === STOP && count > l.gap && this.mcu.time - l.since > 500_000 * US) this.trouble[l.seen ? 'resume' : 'busy'] = this.mcu.time;
  }
  note({ p }, count) {
    const list = p.f_rawbuf;
    list[p.f_rawlen++] = list.BYTES_PER_ELEMENT === 1 ? Math.min(255, count) : count;
  }
  /** No more light for a while, or no more room in the list: the signal is complete. */
  waitForEnd(l) {
    const { mcu } = this;
    const full = l.p.f_rawlen >= l.size - 1;
    const looks = full ? 1 : l.gap + 1 - (this.ticks - l.zero);
    l.end = mcu.later((Math.floor(mcu.time / TICK) + 1 + Math.max(0, looks)) * TICK - mcu.time, () => {
      if (l.p.f_rawlen >= l.size) l.p.f_OverflowFlag = 1;
      l.p.f_StateForISR = STOP;
      l.since = mcu.time;
      l.seen = false;
      const done = l.p.f_ReceiveCompleteCallbackFunction;
      if (done) this.call(done);
    });
  }
  call(fn) {
    const { mcu } = this;
    if (mcu.masked || mcu.inIsr) mcu.later(US, () => this.call(fn));
    else mcu.runIsr(fn);
  }

  /** The LED goes on and off with the signal. */
  show() {
    if (this.led >= 0) this.mcu.setPort(this.led, [...this.listeners.values()].some((l) => l.on && !l.level) ? 1 : 0);
  }
  /** The sketch has switched that LED itself, but the next look at the pin puts it back. */
  written(pin, on) {
    if (pin !== this.led || !this.listeners.size) return;
    if (on) this.trouble.led = this.mcu.time;
    if (this.back && !this.back.dead) return;
    this.back = this.mcu.later(TICK, () => {
      this.back = null;
      this.show();
    });
  }

  /** Timer 2 of the Uno gets another job, so nobody looks at the pin any more until the library is started again. */
  takeTimer(by) {
    const lost = [...this.listeners.values()].filter((l) => l.on);
    if (!lost.length) return;
    for (const l of lost) this.halt(l);
    this.trouble.timer = by;
  }
  /** The interrupts are off for a while (NeoPixels on the Uno). One look is made up for afterwards. */
  darkFor(cycles) {
    const lost = Math.floor(cycles / TICK) - 1;
    if (lost < 1 || !this.listeners.size) return;
    this.blind = true;
    this.mcu.later(cycles, () => {
      this.blind = false;
      this.missed += lost;
      for (const l of this.listeners.values()) {
        if (!l.on) continue;
        const state = l.p.f_StateForISR;
        if (lost > 5 && (state === MARK || (state === SPACE && this.ticks - l.zero < 40))) this.trouble.dark = this.mcu.time;
        if (this.mcu.input[l.pin] !== l.level) this.change(l, this.mcu.input[l.pin]);
      }
    });
  }
}
