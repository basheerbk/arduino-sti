// Every part the simulator knows: how it looks, its settings, and how it behaves electrically.
//
// electrical(props, state) returns elements for the circuit solver, using the part's pin names:
//   { kind: 'res', a, b, r }                     resistor
//   { kind: 'switch', a, b, closed }             switch / button contacts
//   { kind: 'led', a, c, vf }                    LED (anode, cathode, forward voltage)
//   { kind: 'load', a, b, r, threshold }         two-pin load that is "on" above a voltage (buzzer)
//   { kind: 'vsrc', p, n, v, r }                 voltage source with internal resistance (battery)
//   { kind: 'module', vcc, gnd, minV, outputs }  powered module; outputs:
//        { pin, digital: bool }  push-pull digital output
//        { pin, analog: 0..1 }   analog output as a fraction of its supply
// internal: pin pairs that are always connected inside the part.
// device: name of a timing-exact behaviour in sim/devices.js (servo, hcsr04, lcd, stepper).
//         The DHT11 is read by the DHT library itself (arduino/libraries.js).

import './custom.js';
import { breadboardStrips } from './custom.js';

const LED_VF = { red: 1.8, orange: 1.9, yellow: 2.0, green: 2.1, blue: 3.0, white: 3.0 };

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
      { key: 'clap', label: '👏 Clap', type: 'button' },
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
    hint: '4-leg tactile button for the breadboard. Use INPUT_PULLUP, or a 10kΩ pull-down.',
  },
};

/** Palette order (matches the kit list), plus extras. */
export const PALETTE = [
  { title: 'Kit', types: ['led', 'buttonModule', 'pot', 'buzzer', 'servo', 'irSensor', 'ultrasonic', 'soil', 'lcd', 'dht11', 'ldr', 'water', 'stepper', 'sound'] },
  { title: 'Build', types: ['breadboard', 'wire', 'resistor', 'uno', 'esp32', 'battery'] },
  { title: 'Extras', types: ['pushbutton'] },
];

export function createPartElement(type, props) {
  const def = CATALOG[type];
  const el = document.createElement(def.tag);
  def.apply?.(el, props);
  return el;
}
