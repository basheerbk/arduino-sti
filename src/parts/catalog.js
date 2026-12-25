// Every part the simulator knows: how it looks, its settings, and how it behaves electrically.
//
// electrical(props, state) returns elements for the circuit solver, using the part's pin names:
//   { kind: 'res', a, b, r }                     resistor
//   { kind: 'switch', a, b, closed }             switch / button contacts
//   { kind: 'led', a, c, vf }                    LED (anode, cathode, forward voltage)
//   { kind: 'load', a, b, r, threshold }         two-pin load that is "on" above a voltage (buzzer)
//   { kind: 'vsrc', p, n, v, r }                 voltage source with internal resistance (battery)
//   { kind: 'module', vcc, gnd, minV, outputs }  powered module; outputs:
//        { pin, digital: bool, volts? }  push-pull digital output (HIGH is volts, or its supply)
//        { pin, analog: 0..1 }           analog output as a fraction of its supply
//   { kind: 'relay', vcc, gnd, in, com, no, nc, activeLow }  relay module
// An LED can have key and full: light(el, key, brightness) then shows it, for parts with several
// LEDs. full is the current that makes it look fully bright, and name is for warnings.
// mount(el, use): the part itself is used with the mouse or a finger; use(key, value) tells the engine.
// byHand: pressing it while the simulation runs only uses it, and doesn't open its settings.
// view(props, state, result): what setState() gets while the simulation runs.
// pinNames: what a pin is called when the mouse is on it.
// internal: pin pairs that are always connected inside the part.
// device: name of a timing-exact behaviour in sim/devices.js (servo, hcsr04, lcd, stepper…).
//         The DHT11 is read by the DHT library itself (arduino/libraries.js).

import './custom.js';
import { breadboardStrips } from './custom.js';

const LED_VF = { red: 1.8, orange: 1.9, yellow: 2.0, green: 2.1, blue: 3.0, white: 3.0 };

/** The light of one colour of an RGB LED. A little inertia keeps PWM from flickering on the screen. */
function glow(el, key, b) {
  const v = el[key] + (b - el[key]) * 0.4;
  el[key] = v < 0.01 ? 0 : Math.abs(b - v) < 0.01 ? b : v;
}

const SEGMENT_RGB = { red: [255, 50, 38], green: [70, 235, 90], blue: [80, 140, 255], yellow: [255, 214, 50], white: [240, 245, 255] };
const SEGMENTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'];
const SEGMENT_NAMES = {
  A: 'A (top)', B: 'B (top right)', C: 'C (bottom right)', D: 'D (bottom)', E: 'E (bottom left)', F: 'F (top left)', G: 'G (middle)', DP: 'DP (point)',
};
/**
 * A segment of a display with digits. It goes dark a little slower than it lights up, so digits
 * that take turns fast don't flicker on the screen, and slow ones can be seen taking turns.
 */
function segmentLight(el, i, b) {
  el.shown ??= new Float32Array(8 * el.digits);
  const was = el.shown[i];
  let v = b >= was ? b : was + (b - was) * 0.7;
  if (!b && v < 0.04) v = 0;
  if (v === was) return;
  el.shown[i] = v;
  el.shapes ??= [el.shadowRoot.querySelectorAll('polygon'), el.shadowRoot.querySelectorAll('svg > circle')];
  const digit = i >> 3;
  const shape = i % 8 === 7 ? el.shapes[1][digit] : el.shapes[0][digit * 7 + (i % 8)];
  const light = v ** 0.35; // the eye sees half the light as much more than half
  shape.style.fill = `rgb(${SEGMENT_RGB[el.color].map((c) => Math.round(62 + (c - 62) * light))})`;
}
/** A display with 7 segments and a point per digit. commons: the pin of each digit. */
const segmentDisplay = (label, commons, more) => ({
  label,
  tag: 'wokwi-7segment',
  defaults: { common: 'cathode', color: 'red' },
  props: [
    { key: 'common', label: 'Type', type: 'select', options: [['cathode', 'Common cathode (–)'], ['anode', 'Common anode (+)']] },
    { key: 'color', label: 'Color', type: 'select', options: Object.keys(SEGMENT_RGB) },
  ],
  apply: (el, p) => {
    el.digits = commons.length;
    el.color = p.color;
  },
  electrical: (p) => commons.flatMap((com, d) => SEGMENTS.map((pin, s) => ({
    kind: 'led', key: d * 8 + s, vf: LED_VF[p.color], full: 0.008, name: label,
    ...(p.common === 'anode' ? { a: com, c: pin } : { a: pin, c: com }),
  }))),
  light: segmentLight,
  ...more,
});

const pixelPower = () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3, outputs: [] }];

/**
 * A drawing with keys, for the mouse, fingers (also several), or the keyboard after a click on it.
 * isKey(node): is this piece of the drawing a key; turn(node, down): presses it or lets it go;
 * shortcuts: the keys of the keyboard that the drawing knows, because some also mean something on the page.
 */
function useKeys(el, { isKey, turn, shortcuts }) {
  // The drawing listens to the mouse and to touches, so one tap would count as two. Pointers are both.
  for (const type of ['mousedown', 'mouseup', 'touchstart', 'touchend']) el.addEventListener(type, (e) => e.stopPropagation(), { capture: true, passive: true });
  el.addEventListener('pointerdown', (e) => {
    const key = e.composedPath().find(isKey);
    if (!key || e.button > 0 || !el.closest('.locked')) return;
    const at = performance.now();
    turn(key, true);
    const up = (u) => {
      if (u.pointerId !== e.pointerId) return;
      for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, up);
      setTimeout(() => turn(key, false), Math.max(0, 60 - (performance.now() - at))); // the sketch must have time to see a quick tap
    };
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, up);
  });
  el.addEventListener('keydown', (e) => {
    if (shortcuts.test(e.key) && !e.ctrlKey && !e.metaKey && el.closest('.locked')) e.stopPropagation();
  });
}

const KEYPAD_KEYS = ['123A', '456B', '789C', '*0#D'].map((row) => [...row]);
function useKeypad(el, use) {
  const held = {};
  const set = (key, on) => {
    held[key] = on;
    use('keys', { ...held });
  };
  el.addEventListener('button-press', (e) => set(e.detail.key, true));
  el.addEventListener('button-release', (e) => set(e.detail.key, false));
  useKeys(el, {
    isKey: (n) => n.dataset?.keyName,
    turn: (node, down) => (down ? el.down(node.dataset.keyName, node) : el.up(node.dataset.keyName, node)),
    shortcuts: /^[0-9a-d*#]$/i,
  });
}

/** The IR remote: use('key', code), and use('key', null) when it isn't held any more. */
function useRemote(el, use) {
  let held = null;
  const release = () => {
    if (held !== null) use('key', (held = null));
  };
  el.addEventListener('button-press', ({ detail: { key, irCode } }) => {
    if (key === held) return; // a key of the keyboard repeats while it is held
    held = key;
    // the drawing has the codes the way old versions of the library print them, with the bits in the other order
    use('key', parseInt([...irCode.toString(2).padStart(8, '0')].reverse().join(''), 2));
  });
  el.addEventListener('button-release', (e) => e.detail.key === held && release());
  el.addEventListener('focusout', release);
  useKeys(el, {
    isKey: (n) => n.dataset?.btn,
    turn: (node, down) => el.eventHandler(node, node.dataset.btn, down ? 'down' : 'up'),
    shortcuts: /^([0-9omtbpc+-]|arrowleft|arrowright)$/i,
  });
}

const RESISTOR_VALUES = ['100', '220', '330', '1000', '4700', '10000', '100000'];
const ohms = (v) => (v >= 1000 ? `${v / 1000}k` : v) + 'Ω';

export const CATALOG = {
  led: {
    label: 'LED',
    tag: 'wokwi-led',
    defaults: { color: 'red' },
    props: [{ key: 'color', label: 'Color', type: 'select', options: Object.keys(LED_VF) }],
    apply: (el, p) => (el.color = p.color),
    electrical: (p) => [{ kind: 'led', a: 'A', c: 'C', vf: LED_VF[p.color] ?? 2 }],
    hint: 'Long leg (A, anode) to the + side. Always add a resistor (220Ω) in series.',
  },

  buttonModule: {
    label: 'Button Module',
    tag: 'sim-button-module',
    defaults: { activeLow: false },
    props: [{ key: 'activeLow', label: 'Output when pressed', type: 'select', options: [[false, 'HIGH'], [true, 'LOW']] }],
    electrical: (p, s) => [
      { kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 2.5, outputs: [{ pin: 'OUT', digital: !!s.pressed !== !!p.activeLow }] },
    ],
    byHand: true,
    hint: 'Click and hold the red cap. S = signal, + = 5V, – = GND.',
  },

  pot: {
    label: 'Potentiometer',
    tag: 'wokwi-potentiometer',
    defaults: { value: 512 },
    live: [{ key: 'value', label: 'Position', type: 'range', min: 0, max: 1023, step: 1 }],
    apply: (el, p) => (el.value = p.value),
    electrical: (p) => {
      const f = p.value / 1023;
      return [
        { kind: 'res', a: 'VCC', b: 'SIG', r: Math.max(1, (1 - f) * 10000) },
        { kind: 'res', a: 'SIG', b: 'GND', r: Math.max(1, f * 10000) },
      ];
    },
    hint: 'Drag the knob. Outer pins to 5V and GND, middle (SIG) to an analog pin.',
  },

  buzzer: {
    label: 'Buzzer',
    tag: 'wokwi-buzzer',
    defaults: {},
    electrical: () => [{ kind: 'load', a: '1', b: '2', r: 200, threshold: 2 }],
    hint: 'Use tone(pin, frequency). Turn on Sound in the toolbar to hear it.',
  },

  servo: {
    label: 'Servo',
    tag: 'wokwi-servo',
    defaults: {},
    device: 'servo',
    electrical: () => [{ kind: 'module', vcc: 'V+', gnd: 'GND', minV: 4, outputs: [] }],
    hint: 'Brown = GND, red = 5V, orange (PWM) = any digital pin. Use the Servo library.',
  },

  irSensor: {
    label: 'IR Sensor',
    tag: 'sim-ir-sensor',
    defaults: { obstacle: false },
    live: [{ key: 'obstacle', label: 'Obstacle in front', type: 'checkbox' }],
    electrical: (p) => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3, outputs: [{ pin: 'OUT', digital: !p.obstacle }] }],
    clickToggles: 'obstacle',
    hint: 'Click the sensor to put an obstacle in front. OUT reads LOW when something is detected.',
  },

  ultrasonic: {
    label: 'Ultrasonic',
    tag: 'wokwi-hc-sr04',
    defaults: { distance: 100 },
    live: [{ key: 'distance', label: 'Distance (cm)', type: 'range', min: 2, max: 400, step: 1 }],
    device: 'hcsr04',
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 4, outputs: [] }],
    hint: 'HC-SR04. Send a 10µs pulse on TRIG, measure the ECHO pulse with pulseIn().',
  },

  soil: {
    label: 'Soil Moisture',
    tag: 'sim-soil-sensor',
    defaults: { moisture: 30 },
    live: [{ key: 'moisture', label: 'Moisture (%)', type: 'range', min: 0, max: 100, step: 1 }],
    electrical: (p) => [
      {
        kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3,
        outputs: [
          { pin: 'AO', analog: 1 - (p.moisture / 100) * 0.75 }, // dry ≈ 1023, wet ≈ 260
          { pin: 'DO', digital: p.moisture < 50 }, // LOW when wet
        ],
      },
    ],
    view: (p, s) => ({ moisture: p.moisture, wet: p.moisture >= 50 }),
    hint: 'AO gives ~1023 when dry and lower when wet. DO goes LOW when wet.',
  },

  lcd: {
    label: 'LCD I2C 16×2',
    tag: 'wokwi-lcd1602',
    defaults: { address: 0x27 },
    props: [{ key: 'address', label: 'I2C address', type: 'select', options: [[0x27, '0x27'], [0x3f, '0x3F']] }],
    apply: (el) => (el.pins = 'i2c'),
    device: 'lcd',
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 4, outputs: [] }],
    hint: 'SDA → A4, SCL → A5. Use the LiquidCrystal_I2C library: LiquidCrystal_I2C lcd(0x27, 16, 2);',
  },

  pixelStrip: {
    label: 'NeoPixel Strip',
    tag: 'sim-pixels',
    defaults: { count: 8 },
    props: [{ key: 'count', label: 'LEDs', type: 'select', options: [4, 8, 12, 16, 24, 30] }],
    apply: (el, p) => el.setState({ count: p.count, ring: false }),
    pinNames: { VCC: '5V', DIN: 'DIN (data in)', DOUT: 'DOUT (data for the next strip)', 'VCC.2': '5V (for the next strip)', 'GND.2': 'GND (for the next strip)' },
    internal: () => [['VCC', 'VCC.2'], ['GND', 'GND.2']],
    device: 'pixels',
    electrical: pixelPower,
    hint: 'LEDs that each have their own colour, all on one pin: DIN → 6, best with a 330Ω resistor in that wire. Use the Adafruit NeoPixel library: strip.setPixelColor(0, 255, 0, 0); then strip.show();',
  },
  pixelRing: {
    label: 'NeoPixel Ring',
    tag: 'sim-pixels',
    defaults: { count: 16 },
    props: [{ key: 'count', label: 'LEDs', type: 'select', options: [8, 12, 16, 24] }],
    apply: (el, p) => el.setState({ count: p.count, ring: true }),
    pinNames: { VCC: '5V', DIN: 'DIN (data in)', DOUT: 'DOUT (data for the next strip)' },
    device: 'pixels',
    electrical: pixelPower,
    hint: 'LEDs in a circle that each have their own colour. DIN → 6, best with a 330Ω resistor in that wire. Use the Adafruit NeoPixel library, as for the strip.',
  },

  oled: {
    label: 'OLED Display 128×64',
    tag: 'sim-oled',
    defaults: { address: 0x3c, color: 'white' },
    props: [
      { key: 'color', label: 'Colour', type: 'select', options: [['white', 'White'], ['blue', 'Blue'], ['two', 'Yellow and blue']] },
      { key: 'address', label: 'I2C address', type: 'select', options: [[0x3c, '0x3C'], [0x3d, '0x3D']] },
    ],
    apply: (el, p) => el.setState({ color: p.color }),
    device: 'oled',
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3, outputs: [] }],
    hint: 'SDA → A4, SCL → A5 (ESP32: 21 and 22). Use the Adafruit SSD1306 library: display.begin(SSD1306_SWITCHCAPVCC, 0x3C); then print or draw, and call display.display();',
  },

  dht11: {
    label: 'DHT11',
    tag: 'sim-dht11',
    defaults: { temperature: 25, humidity: 60 },
    live: [
      { key: 'temperature', label: 'Temperature (°C)', type: 'range', min: 0, max: 50, step: 1 },
      { key: 'humidity', label: 'Humidity (%)', type: 'range', min: 20, max: 90, step: 1 },
    ],
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3, outputs: [] }],
    view: (p) => ({ temperature: p.temperature, humidity: p.humidity }),
    hint: 'Temperature & humidity. Use the "DHT sensor library": DHT dht(pin, DHT11);',
  },

  ldr: {
    label: 'LDR Module',
    tag: 'wokwi-photoresistor-sensor',
    defaults: { light: 60 },
    live: [{ key: 'light', label: 'Light (%)', type: 'range', min: 0, max: 100, step: 1 }],
    electrical: (p) => [
      {
        kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3,
        outputs: [
          { pin: 'AO', analog: 0.95 - (p.light / 100) * 0.9 }, // bright = low voltage
          { pin: 'DO', digital: p.light < 50 }, // LOW when bright
        ],
      },
    ],
    hint: 'Light sensor. AO drops as light increases. DO goes LOW when it is bright.',
  },

  water: {
    label: 'Water Level',
    tag: 'sim-water-sensor',
    defaults: { level: 20 },
    live: [{ key: 'level', label: 'Water level (%)', type: 'range', min: 0, max: 100, step: 1 }],
    electrical: (p) => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3, outputs: [{ pin: 'S', analog: (p.level / 100) * 0.7 }] }],
    view: (p) => ({ level: p.level }),
    hint: 'S gives 0 when dry, up to ~700 when fully under water.',
  },

  stepper: {
    label: 'Stepper + Driver',
    tag: 'sim-stepper-driver',
    defaults: {},
    device: 'stepper',
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 4, outputs: [] }],
    hint: '28BYJ-48 + ULN2003. IN1–IN4 to 4 pins (e.g. 8–11). Stepper s(2048, 8, 10, 9, 11);',
  },

  sound: {
    label: 'Sound Sensor',
    tag: 'wokwi-small-sound-sensor',
    defaults: { level: 10 },
    live: [
      { key: 'level', label: 'Noise level (%)', type: 'range', min: 0, max: 100, step: 1 },
      { key: 'clap', label: '👏 Clap', type: 'button', act: (s) => (s.clapUntil = performance.now() + 150) },
    ],
    electrical: (p, s) => {
      const level = s.clapUntil > performance.now() ? 100 : p.level;
      return [
        {
          kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 3,
          outputs: [
            { pin: 'AOUT', analog: 0.5 + (s.noise ?? 0) * (level / 100) * 0.45 },
            { pin: 'DOUT', digital: level >= 60 }, // HIGH when loud
          ],
        },
      ];
    },
    noisy: true,
    hint: 'Press Clap for a loud sound. DOUT goes HIGH when loud; AOUT swings around 512.',
  },

  breadboard: {
    label: 'Breadboard',
    tag: 'sim-breadboard',
    defaults: {},
    internal: () => breadboardStrips(),
    hint: 'Holes in each numbered column (a–e, f–j) are connected. The + and – rails run along the whole edge.',
  },

  resistor: {
    label: 'Resistor',
    tag: 'wokwi-resistor',
    defaults: { value: '220' },
    props: [{ key: 'value', label: 'Resistance', type: 'select', options: RESISTOR_VALUES.map((v) => [v, ohms(+v)]) }],
    apply: (el, p) => (el.value = p.value),
    electrical: (p) => [{ kind: 'res', a: '1', b: '2', r: +p.value }],
    hint: '220Ω for LEDs, 10kΩ for pull-up / pull-down.',
  },

  uno: {
    label: 'Arduino Uno',
    tag: 'wokwi-arduino-uno',
    defaults: {},
    single: true,
    internal: () => [
      ['GND.1', 'GND.2', 'GND.3'],
      ['A4', 'A4.2'],
      ['A5', 'A5.2'],
    ],
    hint: 'The Uno. Its pins are driven by your sketch.',
  },

  esp32: {
    label: 'ESP32 DevKit V1',
    tag: 'wokwi-esp32-devkit-v1',
    defaults: {},
    single: true,
    internal: () => [['GND.1', 'GND.2']],
    hint: 'The ESP32. Its pins work at 3.3V. D34, D35, VP and VN are inputs only.',
  },

  battery: {
    label: '9V Battery',
    tag: 'sim-battery-9v',
    defaults: {},
    electrical: () => [{ kind: 'vsrc', p: '+', n: '-', v: 9, r: 0.5 }],
    hint: 'Connect – to the Arduino GND if it shares a circuit with the Uno.',
  },

  pushbutton: {
    label: 'Push Button',
    tag: 'wokwi-pushbutton',
    defaults: { color: 'green' },
    props: [{ key: 'color', label: 'Color', type: 'select', options: ['red', 'green', 'blue', 'yellow', 'white', 'black'] }],
    apply: (el, p) => (el.color = p.color),
    internal: () => [['1.l', '1.r'], ['2.l', '2.r']],
    electrical: (p, s) => [{ kind: 'switch', a: '1.l', b: '2.l', closed: !!s.pressed }],
    byHand: true,
    hint: '4-leg tactile button for the breadboard. Use INPUT_PULLUP, or a 10kΩ pull-down.',
  },

  rgbLed: {
    label: 'RGB LED',
    tag: 'wokwi-rgb-led',
    defaults: { common: 'cathode' },
    props: [{ key: 'common', label: 'Longest leg', type: 'select', options: [['cathode', '– (common cathode)'], ['anode', '+ (common anode)']] }],
    electrical: (p) => [['R', 'ledRed', 1.9, 'red'], ['G', 'ledGreen', 2.7, 'green'], ['B', 'ledBlue', 2.7, 'blue']].map(([pin, key, vf, color]) => ({
      kind: 'led', key, vf, full: 0.004, name: `RGB LED (${color})`,
      ...(p.common === 'anode' ? { a: 'COM', c: pin } : { a: pin, c: 'COM' }),
    })),
    light: glow,
    pinNames: { R: 'red', G: 'green', B: 'blue', COM: 'COM (longest leg)' },
    hint: 'Three LEDs in one: red, green and blue. The longest leg (COM) goes to GND. R, G and B each need their own 220Ω resistor and a PWM pin.',
  },

  sevenSegment: segmentDisplay('7-Segment Display', ['COM.1'], {
    internal: () => [['COM.1', 'COM.2']],
    pinNames: { ...SEGMENT_NAMES, 'COM.1': 'COM', 'COM.2': 'COM' },
    hint: 'One digit: 7 LEDs and a point. Each segment (A to G, DP) needs its own 220Ω resistor. COM goes to GND, or to 5V if you choose common anode.',
  }),

  sevenSegment4: segmentDisplay('4-Digit Display', ['DIG1', 'DIG2', 'DIG3', 'DIG4'], {
    pinNames: { ...SEGMENT_NAMES, DIG1: 'DIG1 (left digit)', DIG2: 'DIG2', DIG3: 'DIG3', DIG4: 'DIG4 (right digit)', COM: 'not used', CLN: 'not used' },
    hint: 'Four digits that share the segment pins, so your sketch lights them one after the other, very fast. The SevSeg library does that. Put a 330Ω resistor on each of the 4 digit pins (resistorsOnSegments = false).',
  }),

  relay: {
    label: 'Relay Module',
    tag: 'sim-relay',
    defaults: { activeLow: false },
    props: [{ key: 'activeLow', label: 'Switches on with', type: 'select', options: [[false, 'HIGH'], [true, 'LOW']] }],
    electrical: (p) => [{ kind: 'relay', vcc: 'VCC', gnd: 'GND', in: 'IN', com: 'COM', no: 'NO', nc: 'NC', activeLow: !!p.activeLow }],
    view: (p, s, r) => ({ on: !!r?.on }),
    pinNames: { VCC: 'VCC (+5V)', IN: 'IN (signal)', COM: 'COM (common)', NO: 'NO (normally open)', NC: 'NC (normally closed)' },
    hint: 'A switch that your sketch controls. COM connects to NC when it is off and to NO when it is on. On a real relay, never touch or wire mains voltage.',
  },

  pir: {
    label: 'Motion Sensor',
    tag: 'sim-pir',
    defaults: { hold: 5 },
    props: [{ key: 'hold', label: 'Stays HIGH for', type: 'select', options: [[3, '3 seconds'], [5, '5 seconds'], [10, '10 seconds']] }],
    live: [{ key: 'move', label: '👋 Move', type: 'button' }],
    device: 'pir',
    electrical: (p, s) => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 4, outputs: [{ pin: 'OUT', digital: !!s.motion, volts: 3.3 }] }],
    mount: (el, use) => el.addEventListener('pointerdown', () => use('move', true)),
    byHand: true,
    view: (p, s) => ({ motion: !!s.motion }),
    hint: 'PIR sensor HC-SR501. Click it to move in front of it: OUT goes HIGH for a few seconds.',
  },

  keypad: {
    label: 'Keypad 4×4',
    tag: 'wokwi-membrane-keypad',
    defaults: {},
    apply: (el) => (el.connector = true),
    electrical: (p, s) => KEYPAD_KEYS.flatMap((row, r) => row.map((key, c) => ({ kind: 'switch', a: `R${r + 1}`, b: `C${c + 1}`, closed: !!s.keys?.[key] }))),
    mount: useKeypad,
    byHand: true,
    pinNames: { R1: 'R1 (row 1: 1 2 3 A)', R2: 'R2 (row 2)', R3: 'R3 (row 3)', R4: 'R4 (row 4: * 0 # D)', C1: 'C1 (column 1: 1 4 7 *)', C2: 'C2 (column 2)', C3: 'C3 (column 3)', C4: 'C4 (column 4: A B C D)' },
    hint: 'Eight wires, straight to 8 pins. Use the Keypad library. After a click on a key, the keys 0–9, A–D, * and # of your keyboard work too.',
  },

  irRemote: {
    label: 'IR Remote',
    tag: 'wokwi-ir-remote',
    defaults: {},
    device: 'irRemote',
    mount: useRemote,
    byHand: true,
    hint: 'Its light can only be seen by an IR Receiver, so it has no wires. The codes of the keys (hex): ⏻ 45, MENU 47, TEST 44, + 40, ↩ 43, ⏮ 7, ▶ 15, ⏭ 9, 0 16, – 19, C D, 1 C, 2 18, 3 5E, 4 8, 5 1C, 6 5A, 7 42, 8 52, 9 4A.',
  },

  irReceiver: {
    label: 'IR Receiver',
    tag: 'wokwi-ir-receiver',
    defaults: {},
    device: 'irReceiver',
    electrical: () => [{ kind: 'module', vcc: 'VCC', gnd: 'GND', minV: 2.5, outputs: [{ pin: 'DAT', digital: true }] }],
    pinNames: { VCC: 'VCC (+)', DAT: 'DAT (signal)' },
    hint: 'Receives the keys of the IR Remote. DAT goes to a pin, for example 2, and the IRremote library reads it. On a real module the pins can be in another order, so read its letters.',
  },

  joystick: {
    label: 'Joystick',
    tag: 'sim-joystick',
    defaults: {},
    electrical: (p, s) => [['VRx', s.x ?? 0], ['VRy', s.y ?? 0]].flatMap(([pin, at]) => {
      const f = (at + 1) / 2;
      return [
        { kind: 'res', a: 'VCC', b: pin, r: Math.max(1, (1 - f) * 10000) },
        { kind: 'res', a: pin, b: 'GND', r: Math.max(1, f * 10000) },
      ];
    }).concat({ kind: 'switch', a: 'SW', b: 'GND', closed: !!s.pressed }),
    mount: (el, use) => el.addEventListener('use', (e) => use(e.detail)),
    byHand: true,
    pinNames: { VCC: '+5V', VRx: 'VRx (left – right)', VRy: 'VRy (up – down)', SW: 'SW (press)' },
    hint: 'Start the simulation, then drag the stick, or press it. VRx and VRy go to analog pins, SW to a pin with INPUT_PULLUP (LOW when pressed).',
  },
};

/** Palette order (matches the kit list), plus extras. */
export const PALETTE = [
  { title: 'Kit', types: ['led', 'buttonModule', 'pot', 'buzzer', 'servo', 'irSensor', 'ultrasonic', 'soil', 'lcd', 'dht11', 'ldr', 'water', 'stepper', 'sound'] },
  { title: 'Build', types: ['breadboard', 'wire', 'resistor', 'uno', 'esp32', 'battery'] },
  { title: 'More lights and displays', types: ['rgbLed', 'pixelStrip', 'pixelRing', 'sevenSegment', 'sevenSegment4', 'oled'] },
  { title: 'More inputs and switches', types: ['pushbutton', 'keypad', 'joystick', 'pir', 'irRemote', 'irReceiver', 'relay'] },
];

/** Other words that people look for a part with. The search also reads its name and its hint. */
export const OTHER_NAMES = {
  led: 'light', buttonModule: 'push switch', pot: 'knob', buzzer: 'speaker sound music', servo: 'motor sg90', irSensor: 'infrared obstacle',
  ultrasonic: 'distance sensor hcsr04', soil: 'sensor', lcd: 'screen display 1602', dht11: 'sensor', ldr: 'photoresistor', water: 'sensor',
  stepper: 'motor', sound: 'microphone', esp32: 'board', uno: 'board', battery: 'power', pushbutton: 'switch',
  rgbLed: 'light color', pixelStrip: 'ws2812b rgb light color', pixelRing: 'ws2812b rgb light color', sevenSegment: 'seven number', sevenSegment4: '7 seven number clock',
  oled: 'screen', keypad: 'matrix buttons', joystick: 'thumb', pir: 'infrared', irRemote: 'infrared control', irReceiver: 'infrared tsop vs1838b sensor',
};

export function createPartElement(type, props) {
  const def = CATALOG[type];
  const el = document.createElement(def.tag);
  def.apply?.(el, props);
  return el;
}
