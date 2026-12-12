// The boards the simulator can run. A project holds one of them; everything that differs
// between an Uno and an ESP32 (pin names, voltages, analog range, PWM) is described here.

const UNO_PWM = { 3: 490, 5: 976, 6: 976, 9: 490, 10: 490, 11: 490 };

// Header pin name on the drawing -> GPIO number
const ESP32_PINS = {
  TX0: 1, RX0: 3, RX2: 16, TX2: 17, VP: 36, VN: 39,
  ...Object.fromEntries([2, 4, 5, 12, 13, 14, 15, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35].map((n) => [`D${n}`, n])),
};
const ESP32_NAMES = Object.fromEntries(Object.entries(ESP32_PINS).map(([name, n]) => [n, name]));
const ESP32_INPUT_ONLY = new Set([34, 35, 36, 39]);

export const BOARDS = {
  uno: {
    type: 'uno',
    name: 'Arduino Uno',
    short: 'Arduino',
    volts: 5, // logic level
    adcBits: 10,
    pinCount: 20,
    /** [pin number, header pin name] of every pin a sketch can use */
    pins: [...Array(20).keys()].map((n) => [n, n < 14 ? String(n) : `A${n - 14}`]),
    pinNumber(name) {
      if (/^\d+$/.test(name)) return Number(name);
      const m = /^A([0-5])(\.2)?$/.exec(name);
      return m ? 14 + Number(m[1]) : null;
    },
    supplies: [['5V', 5, 0.05], ['3.3V', 3.3, 0.2], ['IOREF', 5, 1]],
    validPin: (n) => n >= 0 && n < 20,
    canOutput: (n) => n >= 0 && n < 20,
    pwmFreq: (n) => UNO_PWM[n] ?? 0,
    /** analogRead(n) -> the pin that is measured, or -1 (A0 can also be written as 0) */
    analogPin: (n) => (n >= 0 && n < 6 ? n + 14 : n >= 14 && n < 20 ? n : -1),
    interrupt: (n) => (n === 2 ? 0 : n === 3 ? 1 : -1),
    ledPin: 13,
    setLed: (el, on) => (el.led13 = on),
    pinText: (n) => (n < 14 ? `D${n}` : `A${n - 14}`),
    ground: 'GND.1',
  },
  esp32: {
    type: 'esp32',
    name: 'ESP32 DevKit V1',
    short: 'ESP32',
    volts: 3.3,
    adcBits: 12,
    pinCount: 40,
    pins: Object.entries(ESP32_PINS).map(([name, n]) => [n, name]),
    pinNumber: (name) => ESP32_PINS[name] ?? null,
    supplies: [['VIN', 5, 0.05], ['3V3', 3.3, 0.2]], // VIN carries the 5V from USB
    validPin: (n) => n in ESP32_NAMES,
    canOutput: (n) => n in ESP32_NAMES && !ESP32_INPUT_ONLY.has(n),
    pwmFreq: (n) => (n in ESP32_NAMES && !ESP32_INPUT_ONLY.has(n) ? 1000 : 0),
    analogPin: (n) => ([2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39].includes(n) ? n : -1),
    interrupt: (n) => (n in ESP32_NAMES ? n : -1),
    ledPin: 2,
    setLed: (el, on) => (el.led1 = on),
    pinText: (n) => `GPIO${n}`,
    ground: 'GND.1',
  },
};

/** The board part of a project (there is always exactly one). */
export const boardPart = (project) => project.parts.find((p) => p.type in BOARDS);

let current = BOARDS.uno;
/** The board of the project that is open: the sketch checker reads it. */
export const currentBoard = () => current;
export function setBoard(type) {
  current = BOARDS[type] ?? BOARDS.uno;
}
