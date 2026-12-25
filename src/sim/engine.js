// Connects the virtual board to the wired circuit: solves the circuit whenever the
// sketch changes a pin, feeds voltages back into input/analog pins, and updates parts.
import { CATALOG } from '../parts/catalog.js';
import { solve } from '../circuit/solver.js';
import { pinKey } from '../circuit/netlist.js';
import { VirtualUno, PinState, CLOCK_HZ } from '../arduino/runtime.js';
import { LIBS } from '../arduino/libraries.js';
import { DEVICES, I2CBus, PixelBus, InfraredBus } from './devices.js';
import { BOARDS, boardPart } from '../boards.js';

const { Low, High, Input, InputPullUp, InputPullDown, Analog } = PinState;
const isInput = (m) => m === Input || m === InputPullUp || m === InputPullDown;
const NET_KEYS = ['a', 'b', 'c', 'p', 'n', 'vcc', 'gnd', 'in', 'com', 'no', 'nc'];
const LED_FULL_CURRENT = 0.012; // A — LED looks fully bright at this current

export class Engine {
  /**
   * @param program  translated sketch (arduino/cpp/compile.js)
   * @param project  { parts, wires }
   * @param netlist  from buildNetlist()
   * @param elements Map partId -> DOM element
   * @param state    Map partId -> runtime state ({ pressed, ... })
   */
  constructor({ program, project, netlist, elements, state, onWarnings, onSerial, onError, onFrame }) {
    Object.assign(this, { project, netlist, elements, state, onWarnings, onError, onFrame });
    this.i2c = new I2CBus(this);
    this.pixels = new PixelBus(this);
    this.infrared = new InfraredBus(this);
    this.mcu = new VirtualUno(program, LIBS, BOARDS[boardPart(project).type]);
    this.mcu.onSerial = onSerial;
    this.mcu.onError = (e) => {
      this.stop();
      this.onError?.(e);
    };
    this.mcu.env = this;
    this.mcu.i2c = this.i2c;
    this.running = false;

    this.boardPart = boardPart(project);
    this.board = BOARDS[this.boardPart.type];
    this.boardEl = elements.get(this.boardPart.id);
    this.ground = netlist.net(this.boardPart.id, this.board.ground);
    this.pinNets = [];
    for (const [pin, name] of this.board.pins) this.pinNets[pin] = netlist.net(this.boardPart.id, name);

    this.modes = new Array(this.board.pinCount).fill(Input);
    this.claimed = new Set();
    this.pinListeners = new Map();
    this.cache = new Map();
    this.sol = null;
    this.prevSol = null;

    this.devices = [];
    for (const part of project.parts) {
      const kind = CATALOG[part.type].device;
      if (kind && DEVICES[kind]) this.devices.push(new DEVICES[kind]({ engine: this, part, el: elements.get(part.id), netlist, state: state.get(part.id) }));
    }
    this.buildPartElements();

    this.mcu.onPinsChanged = () => this.onPortChange();

    this.typeOf = new Map(project.parts.map((p) => [p.id, p.type]));
    this.lastT = 0;
    this.frameStart = 0;
    this.applyState();
    this.warnings = [];
  }

  // ---------- API for devices ----------
  get cycles() {
    return this.mcu.time;
  }
  mode(pin) {
    return this.modes[pin];
  }
  onPin(pin, fn) {
    if (!this.pinListeners.has(pin)) this.pinListeners.set(pin, []);
    this.pinListeners.get(pin).push(fn);
  }
  /** The device sets the level of this pin itself, until freePin(). */
  claimPin(pin) {
    this.claimed.add(pin);
  }
  freePin(pin) {
    this.claimed.delete(pin);
  }
  setInput(pin, value) {
    this.mcu.setInput(pin, value);
  }
  schedule(cycles, fn) {
    this.mcu.schedule(cycles, fn);
  }
  isPowered(partId) {
    const idx = this.moduleOf.get(partId);
    return idx !== undefined && !!this.sol?.results[idx]?.powered;
  }

  /** Somebody used a part: pressed a key, tilted the joystick, moved in front of the sensor… */
  interact(partId, key, value) {
    for (const d of this.devices) if (d.part.id === partId) d.interact?.(key, value);
    this.invalidate();
  }

  /** A sensor part wired to an Arduino pin (used by the DHT library). */
  sensor(type, pinName, pin) {
    const part = this.project.parts.find((p) => p.type === type && this.netlist.arduinoPin(p.id, pinName) === pin);
    return part ? { props: part.props, powered: this.isPowered(part.id) } : null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const step = (now) => {
      if (!this.running) return;
      const dt = Math.min(now - last, 50); // cap so a slow frame doesn't freeze the page
      last = now;
      this.raf = requestAnimationFrame(step);
      this.mcu.run(Math.round((dt / 1000) * CLOCK_HZ));
      if (!this.running) return; // the sketch stopped with an error
      try {
        this.frame(dt);
        this.onFrame?.(this, dt);
      } catch (e) {
        console.error(e); // a display glitch must not stop the simulation
      }
    };
    this.raf = requestAnimationFrame(step);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  sendSerial(text) {
    this.mcu.Serial.receive(text);
  }
  get seconds() {
    return this.mcu.seconds;
  }

  /** A part's settings or runtime state changed (button press, slider...). */
  invalidate() {
    this.integrate(this.mcu.time);
    this.buildPartElements();
    this.cache.clear();
    this.applyState();
  }

  // ---------- Circuit ----------

  buildPartElements() {
    const net = (part, pin) => this.netlist.netOf.get(pinKey(part.id, pin));
    const list = [];
    this.moduleOf = new Map();
    this.partOfElement = [];
    for (const part of this.project.parts) {
      const def = CATALOG[part.type];
      if (!def.electrical) continue;
      for (const e of def.electrical(part.props, this.state.get(part.id) ?? {})) {
        const m = { ...e, part: part.id };
        for (const k of NET_KEYS) if (typeof e[k] === 'string') m[k] = net(part, e[k]);
        if (e.outputs) m.outputs = e.outputs.map((o) => ({ ...o, net: net(part, o.pin) }));
        if (e.kind === 'module' || e.kind === 'relay') this.moduleOf.set(part.id, list.length);
        list.push(m);
      }
    }
    if (this.partElements?.length !== list.length) {
      this.acc = new Float64Array(list.length);
      this.waves = []; // per load: last switch-on, and the waves seen in this frame
      this.steady = [];
    }
    this.partElements = list;

    // Pins with nothing on them: analogRead() gives noise there, like on a real board.
    const used = new Set([this.ground, ...this.board.supplies.map(([name]) => this.netlist.net(this.boardPart.id, name))]);
    for (const e of list) {
      for (const k of NET_KEYS) if (typeof e[k] === 'number') used.add(e[k]);
      for (const o of e.outputs ?? []) used.add(o.net);
    }
    const pinsOn = new Map();
    for (const [pin] of this.board.pins) pinsOn.set(this.pinNets[pin], (pinsOn.get(this.pinNets[pin]) ?? 0) + 1);
    this.loose = new Set(this.board.pins.map(([pin]) => pin).filter((pin) => !used.has(this.pinNets[pin]) && pinsOn.get(this.pinNets[pin]) === 1));
  }

  arduinoElements() {
    const g = this.ground;
    const high = this.board.volts;
    const list = this.board.supplies.map(([name, v, r]) => ({ kind: 'src', p: this.netlist.net(this.boardPart.id, name), n: g, v, r, tag: name }));
    for (const [pin] of this.board.pins) {
      const m = this.modes[pin];
      if (m === High || m === Low) list.push({ kind: 'src', p: this.pinNets[pin], n: g, v: m === High ? high : 0, r: 25, tag: pin });
      else if (m === InputPullUp) list.push({ kind: 'src', p: this.pinNets[pin], n: g, v: high, r: 35000, tag: 'pullup' });
      else if (m === InputPullDown) list.push({ kind: 'src', p: this.pinNets[pin], n: g, v: 0, r: 45000, tag: 'pulldown' });
      else if (m >= Analog) list.push({ kind: 'src', p: this.pinNets[pin], n: g, v: ((m - Analog) / 255) * high, r: 25, tag: pin }); // dacWrite()
    }
    return list;
  }

  solveNow() {
    const all = this.partElements.concat(this.arduinoElements());
    // Only nets that something is attached to take part in the solve.
    const index = new Map([[this.ground, 0]]);
    const idx = (net) => {
      if (!index.has(net)) index.set(net, index.size);
      return index.get(net);
    };
    const mapped = all.map((e) => {
      const m = { ...e };
      for (const k of NET_KEYS) if (typeof e[k] === 'number') m[k] = idx(e[k]);
      if (e.outputs) m.outputs = e.outputs.map((o) => ({ ...o, net: idx(o.net) }));
      return m;
    });
    const { v, results } = solve(index.size, 0, mapped);
    const volts = (net) => (index.has(net) ? v[index.get(net)] : 0);
    return { volts, results, all };
  }

  onPortChange() {
    const changed = [];
    for (const [pin] of this.board.pins) {
      const m = this.mcu.pinState(pin);
      if (m !== this.modes[pin]) changed.push([pin, m, this.modes[pin]]);
    }
    if (!changed.length) return;
    this.integrate(this.mcu.time);
    for (const [pin, m] of changed) this.modes[pin] = m;
    this.applyState();
    for (const [pin, m, prev] of changed) for (const fn of this.pinListeners.get(pin) ?? []) fn(m, prev);
  }

  applyState() {
    const key = this.modes.join();
    let sol = this.cache.get(key);
    if (!sol) {
      sol = this.solveNow();
      if (this.cache.size > 400) this.cache.clear(); // a display with many LEDs goes through a lot of them
      this.cache.set(key, sol);
    }
    const prev = this.sol;
    this.sol = sol;
    if (prev) {
      // the time from one switch-on of a load (buzzer) to the next gives the tone frequency
      this.partElements.forEach((e, i) => {
        if (e.kind === 'load' && !prev.results[i]?.on && sol.results[i]?.on) this.onRise(i);
      });
    }
    for (const [pin] of this.board.pins) {
      const m = this.modes[pin];
      if (isInput(m) && !this.claimed.has(pin)) {
        this.mcu.setInput(pin, sol.volts(this.pinNets[pin]) > this.board.volts / 2);
      }
      this.mcu.analog[pin] = m === Input && this.loose.has(pin) ? NaN : Math.max(0, Math.min(this.board.volts, sol.volts(this.pinNets[pin])));
    }
  }

  onRise(i) {
    const w = (this.waves[i] ??= { last: -Infinity, count: 0, sum: 0 });
    const period = this.mcu.time - w.last;
    w.last = this.mcu.time;
    if (period < CLOCK_HZ / 30) { // slower than 30 Hz is clicks, not a tone
      w.count++;
      w.sum += period;
    }
  }

  integrate(now) {
    const dt = now - this.lastT;
    if (dt > 0 && this.sol) {
      this.partElements.forEach((e, i) => {
        const r = this.sol.results[i];
        if (e.kind === 'led') this.acc[i] += (e.full ? Math.min(1, r.current / e.full) : r.current / LED_FULL_CURRENT) * dt;
        else if (e.kind === 'load' && r.on) this.acc[i] += dt;
      });
      if (this.modes[this.board.ledPin] === High) this.accLed = (this.accLed ?? 0) + dt;
    }
    this.lastT = now;
  }

  // ---------- Per animation frame ----------

  frame() {
    // Noisy parts (sound sensor) get a fresh random sample every frame.
    let noisy = false;
    for (const part of this.project.parts) {
      if (CATALOG[part.type].noisy) {
        this.state.get(part.id).noise = Math.random() * 2 - 1;
        noisy = true;
      }
    }
    if (noisy) this.invalidate();

    const now = this.mcu.time;
    this.integrate(now);
    const span = Math.max(1, now - this.frameStart);
    const seconds = span / CLOCK_HZ;
    let tone = 0;

    this.partElements.forEach((e, i) => {
      const el = this.elements.get(e.part);
      if (e.kind === 'led') {
        const b = Math.min(1, this.acc[i] / span);
        const { light } = CATALOG[this.typeOf.get(e.part)];
        if (light) light(el, e.key, b);
        else {
          el.value = b > 0.02;
          el.brightness = b;
        }
      } else if (e.kind === 'load') {
        const onFrac = this.acc[i] / span;
        const w = this.waves[i];
        const freq = w?.count ? (w.count / w.sum) * CLOCK_HZ : 0;
        if (w) w.count = w.sum = 0;
        // Steady on = active buzzer beep. Wait a little: a short frame can see one half of a tone() wave.
        this.steady[i] = !freq && onFrac > 0.9 ? (this.steady[i] ?? 0) + seconds : 0;
        const f = freq || (this.steady[i] > 0.05 ? 2300 : 0);
        el.hasSignal = f > 0;
        if (f > 0 && !tone) tone = f;
      }
    });
    this.tone = tone;
    this.board.setLed(this.boardEl, (this.accLed ?? 0) / span > 0.02);
    this.acc.fill(0);
    this.accLed = 0;
    this.frameStart = now;

    this.updateModuleViews();
    for (const d of this.devices) d.frame?.();
    this.checkWarnings();
  }

  updateModuleViews() {
    for (const part of this.project.parts) {
      const def = CATALOG[part.type];
      const el = this.elements.get(part.id);
      const idx = this.moduleOf.get(part.id);
      if (idx === undefined) continue;
      const { powered: on, ...more } = this.sol.results[idx] ?? {};
      const powered = !!on;
      const outputs = this.partElements[idx].outputs;
      const out = (pin) => outputs.find((o) => o.pin === pin);
      if (part.type === 'ldr') {
        el.ledPower = powered;
        el.ledDO = powered && !out('DO').digital;
      } else if (part.type === 'sound') {
        el.ledPower = powered;
        el.ledSignal = powered && out('DOUT').digital;
      } else if (el.setState) {
        el.setState({ powered, ...(def.view?.(part.props, this.state.get(part.id), more) ?? {}) });
      }
    }
  }

  /** Why does nothing answer at an I2C address? */
  silentAt(addr) {
    const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
    const name = (d) => CATALOG[d.part.type].label;
    const { devices, pins } = this.i2c;
    const same = devices.find((d) => d.address === addr);
    const other = devices.find((d) => d.present) ?? devices[0];
    const why = same ? `Check the wires of the ${name(same)}: VCC, GND, SDA to ${this.board.pinText(pins[0])} and SCL to ${this.board.pinText(pins[1])}.`
      : other ? `The ${name(other)} has the address ${hex(other.address)}: use that in the code.` : 'There is no part with this address in the circuit.';
    return `Nothing answers at the I2C address ${hex(addr)}. ${why}`;
  }

  /** Colours for NeoPixels that no strip gets, and strips that need more current than the board can give. */
  pixelWarnings() {
    const { strips, deaf } = this.pixels;
    const name = (s) => CATALOG[s.part.type].label;
    const list = [...deaf].map(([pin, isOutput]) => {
      const strip = strips.find((s) => s.inputs.has(this.pinNets[pin]));
      const text = this.board.pinText(pin);
      if (strip && !strip.powered) return `The ${name(strip)} has no power: connect VCC to 5V, and GND to GND.`;
      if (!strip) return `The sketch sends NeoPixel colours to pin ${text}, but ${strips.length ? 'no DIN is connected to it' : 'there are no NeoPixels in the circuit'}.`;
      return isOutput ? null : `The sketch sends NeoPixel colours to pin ${text} before begin(): call it once in setup().`;
    });
    const need = strips.filter((s) => this.board.supplies.some(([supply]) => this.netlist.net(this.boardPart.id, supply) === this.netlist.net(s.part.id, 'VCC'))).reduce((sum, s) => sum + s.current, 0);
    if (need > 500) list.push(`The NeoPixels need about ${Math.round(need / 50) * 50} mA with these colours, and a board on USB gives about 500 mA. Use setBrightness(), or give them a 5V supply of their own.`);
    return list.filter(Boolean);
  }

  /** Why does the sketch get nothing from the IR remote? */
  irWarnings() {
    const { receivers, sent } = this.infrared;
    const { irInput } = this.mcu;
    const trouble = irInput?.trouble ?? {};
    const lately = (t, seconds = 4) => this.mcu.time - t < seconds * CLOCK_HZ;
    const pins = (list) => list.map((pin) => this.board.pinText(pin)).join(' and ');
    const list = [];
    if (lately(sent)) {
      if (!receivers.length) list.push('There is no IR Receiver in the circuit, so nothing sees the light of the remote.');
      const heard = [...(irInput?.listeners.values() ?? [])].map((l) => l.pin);
      for (const r of receivers) {
        if (!r.powered) list.push(`The IR Receiver has no power: connect VCC to ${this.board.supplies[0][0]}, and GND to GND.`);
        else if (!r.pins.length) list.push('DAT of the IR Receiver isn\'t connected to a pin of the board.');
        else if (heard.length && !heard.some((pin) => r.pins.includes(pin))) list.push(`The sketch listens to pin ${pins([...new Set(heard)])}, but DAT of the IR Receiver is connected to pin ${pins(r.pins)}.`);
      }
    }
    if (lately(trouble.resume)) list.push('The sketch hasn\'t called resume() since the last IR signal, so it gets no new ones.');
    if (lately(trouble.busy)) list.push('An IR signal got lost, because the sketch hadn\'t read the one before it yet. Call decode() more often: a long delay() keeps the sketch from doing that.');
    if (lately(trouble.dark)) list.push('A part of an IR signal got lost, because an Uno can\'t receive while show() sends colours to the NeoPixels. Call show() only when a colour has changed, and when IrReceiver.isIdle() is true.');
    if (lately(trouble.led)) list.push(`With ENABLE_LED_FEEDBACK the library switches the LED on pin ${pins([irInput.led])} itself, so digitalWrite() has no effect on it.`);
    if (trouble.timer) {
      list.push(`${trouble.timer} and the IRremote library both need timer 2 of the Uno, so the sketch gets no more IR signals. ${trouble.timer === 'tone()' ? 'Call IrReceiver.start() after the tone has ended.' : 'Use pin 5, 6, 9 or 10 instead.'}`);
    }
    if (lately(trouble.old, 10)) list.push('This sketch is made for version 2 of the IRremote library. On a real board with today\'s version, use IrReceiver.begin(pin), IrReceiver.decode() and IrReceiver.decodedIRData.command.');
    return list;
  }

  checkWarnings() {
    const w = [...this.pixelWarnings(), ...this.irWarnings()];
    const { results, all } = this.sol;
    all.forEach((e, i) => {
      const r = results[i];
      if (!r) return;
      const label = e.part ? e.name ?? CATALOG[this.typeOf.get(e.part)].label : '';
      if (e.kind === 'led' && r.current > 0.03) {
        w.push(`${label}: ${Math.round(r.current * 1000)} mA — it would burn out. Add a 220Ω resistor in series.`);
      } else if (e.kind === 'src' && typeof e.tag === 'number' && Math.abs(r.current) > 0.04) {
        w.push(`Pin ${this.board.pinText(e.tag)} is delivering ${Math.round(Math.abs(r.current) * 1000)} mA (max 40 mA). Look for a short circuit, a missing resistor, or too many LEDs on this pin.`);
      } else if (e.kind === 'src' && this.board.supplies.some(([name]) => name === e.tag) && Math.abs(r.current) > 0.5) {
        w.push(`Short circuit on the ${e.tag} pin!`);
      } else if (e.kind === 'vsrc' && Math.abs(r.current) > 1) {
        w.push(`9V battery is short-circuited!`);
      } else if (e.kind === 'relay' && r.weak) {
        w.push(`${label}: its coil needs 5V to switch. Connect VCC to ${this.board.supplies[0][0]}.`);
      }
    });
    for (const addr of this.i2c.silent) w.push(this.silentAt(addr));
    if (this.mcu.fullAt !== null) {
      const { line, file } = this.mcu.placeOf(this.mcu.fullAt);
      w.push(`Line ${line}${file ? ` of ${file}` : ''}: this String is as long as the memory of the board allows, so nothing more is added to it.`);
    }
    // Keep each warning visible for a while, so a blinking LED doesn't make it flicker.
    const now = performance.now();
    this.seenWarnings ??= new Map();
    for (const msg of w) this.seenWarnings.set(msg.replace(/\d+ mA/g, ''), { msg, at: now });
    const shown = [];
    for (const [k, { msg, at }] of this.seenWarnings) {
      if (now - at > 1500) this.seenWarnings.delete(k);
      else shown.push(msg);
    }
    const key = shown.join('\n');
    if (key !== this.warningKey) {
      this.warningKey = key;
      this.onWarnings?.(shown);
    }
  }
}
