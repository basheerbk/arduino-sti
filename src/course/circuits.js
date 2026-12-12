// Course circuits for Module 1 (classes 2–7): outputs and buttons.
// Used by the lessons (lessons.js) and by scripts/capture-screens.mjs.
// Each function returns { name, code, parts, wires, ids }: a project plus the ids of the parts
// a screenshot needs to watch or press.
//
// Layout: the breadboard sits above the Uno (column n of the board is at x = (30 + n)·P).
// Wires: red = 5V, black = GND, other colours = signals. Routes avoid crossings.
import { Builder, breadboard, mid, vhv, P, RED, BLACK, BLUE, GREEN, YELLOW, ORANGE, PURPLE } from '../projects.js';

const q = (v) => v * P; // grid units (0.1") to pixels

/** Lines of [code, comment] with the comments lined up in one column. */
const aligned = (rows) => {
  const w = Math.max(...rows.filter((r) => r[1]).map((r) => r[0].length)) + 2;
  return rows.map(([c, cm]) => (cm ? `${c.padEnd(w)}// ${cm}` : c)).join('\n');
};

const project = (b, name, code, ids) => ({ name, ...b.done(code), ids });

/** 5V to the bottom + rail, around the left side of the Uno. */
function railPower(b, bb) {
  b.wire('uno:5V', `${bb}:bp1`, RED, (A, B) => [[A.x, q(54.5)], [q(28.5), q(54.5)], [q(28.5), B.y]]);
}

/** Single LED (classes 2 and 5): pin → LED (f18) → resistor (g11–g17) → GND rail. */
function singleLed(b, bb, pin = 8, ohms = '220') {
  const led = b.onBoard('led', 'A', bb, 'f18', { color: 'red' });
  b.onBoard('resistor', '1', bb, 'g11', { value: ohms });
  b.wire(`${bb}:j11`, `${bb}:bn11`, BLACK);
  b.wire(`uno:${pin}`, `${bb}:j18`, ORANGE, mid);
  b.wire('uno:GND.1', `${bb}:bn13`, BLACK, mid);
  return led;
}

/** Class 3 circuit: green (pin 10), yellow (pin 9) and red (pin 8) LEDs, each with a 220 Ω resistor to GND. */
function trafficLights(b, bb) {
  const ids = {};
  // [LED colour, cathode column, Arduino pin, wire colour, wire height]
  const lights = [
    ['green', 2, 10, GREEN, 30],
    ['yellow', 9, 9, YELLOW, 29],
    ['red', 16, 8, ORANGE, 28],
  ];
  for (const [color, c, pin, wire, level] of lights) {
    ids[color] = b.onBoard('led', 'A', bb, `f${c + 1}`, { color });
    b.onBoard('resistor', '1', bb, `g${c}`, { value: '220' });
    b.wire(`${bb}:j${c + 6}`, `${bb}:bn${c + 6}`, BLACK);
    b.wire(`uno:${pin}`, `${bb}:j${c + 1}`, wire, vhv(q(level)));
  }
  b.wire('uno:GND.1', `${bb}:bn2`, BLACK, vhv(q(31)));
  return ids;
}

const TRAFFIC_PINS = [
  ['int redPin = 8;', 'red LED'],
  ['int yellowPin = 9;', 'yellow LED'],
  ['int greenPin = 10;', 'green LED'],
];

export const CIRCUITS = {
  c02() {
    const b = new Builder();
    const bb = breadboard(b);
    const led = singleLed(b, bb, 13, '330');
    const code = `// Blink an LED on the breadboard: pin 13 → LED → 330 Ω → GND

${aligned([
  ['int ledPin = 13;', 'the LED is on pin 13'],
  [''],
  ['void setup() {'],
  ['  pinMode(ledPin, OUTPUT);', 'pin 13 is an output'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  digitalWrite(ledPin, HIGH);', 'LED on'],
  ['  delay(1000);', 'wait 1 second'],
  ['  digitalWrite(ledPin, LOW);', 'LED off'],
  ['  delay(1000);', 'wait 1 second'],
  ['}'],
])}
`;
    return project(b, 'LED on a breadboard', code, { led });
  },

  c03() {
    const b = new Builder();
    const bb = breadboard(b);
    const ids = trafficLights(b, bb);
    const code = `// Traffic light: green, then yellow, then red, over and over

${aligned([
  ...TRAFFIC_PINS,
  [''],
  ['void setup() {'],
  ['  pinMode(redPin, OUTPUT);'],
  ['  pinMode(yellowPin, OUTPUT);'],
  ['  pinMode(greenPin, OUTPUT);'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  digitalWrite(greenPin, HIGH);', 'green: go'],
  ['  delay(3000);'],
  ['  digitalWrite(greenPin, LOW);'],
  [''],
  ['  digitalWrite(yellowPin, HIGH);', 'yellow: get ready to stop'],
  ['  delay(1000);'],
  ['  digitalWrite(yellowPin, LOW);'],
  [''],
  ['  digitalWrite(redPin, HIGH);', 'red: stop'],
  ['  delay(3000);'],
  ['  digitalWrite(redPin, LOW);'],
  ['}'],
])}
`;
    return project(b, 'Traffic light', code, ids);
  },

  c04() {
    const b = new Builder();
    const bb = breadboard(b);
    // Pins 6..2 drive the LEDs from left to right; the resistors alternate rows g and h
    // so their bodies don't sit on top of each other.
    const pins = [6, 5, 4, 3, 2];
    const levels = [30.75, 29.95, 29.15, 28.35, 27.55];
    const colors = [PURPLE, BLUE, GREEN, YELLOW, ORANGE];
    const leds = {};
    pins.forEach((pin, i) => {
      const a = 6 + 4 * i; // anode column
      leds[pin] = b.onBoard('led', 'A', bb, `f${a}`, { color: 'red' });
      b.onBoard('resistor', '1', bb, `${i % 2 ? 'h' : 'g'}${a - 1}`, { value: '220' });
      b.wire(`${bb}:j${a + 5}`, `${bb}:bn${a + 5}`, BLACK);
      b.wire(`uno:${pin}`, `${bb}:j${a}`, colors[i], vhv(q(levels[i])));
    });
    b.wire('uno:GND.1', `${bb}:bn2`, BLACK, vhv(q(31.55)));
    const code = `// LED chaser: lights the LEDs one at a time, along the row

${aligned([
  ['int ledPins[] = {2, 3, 4, 5, 6};', 'the five LED pins'],
  ['int count = 5;', 'how many LEDs'],
  [''],
  ['void setup() {'],
  ['  for (int i = 0; i < count; i++) {'],
  ['    pinMode(ledPins[i], OUTPUT);', 'every LED pin is an output'],
  ['  }'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  for (int i = 0; i < count; i++) {'],
  ['    digitalWrite(ledPins[i], HIGH);', 'this LED on'],
  ['    delay(150);'],
  ['    digitalWrite(ledPins[i], LOW);', 'and off again'],
  ['  }'],
  ['}'],
])}
`;
    return project(b, 'LED chaser', code, { leds, middle: leds[4] });
  },

  c05() {
    const b = new Builder();
    const bb = breadboard(b);
    const led = singleLed(b, bb);
    // The button module plugs straight into the board: OUT f26, VCC f27, GND f28.
    const button = b.onBoard('buttonModule', 'OUT', bb, 'f26');
    b.wire(`${bb}:j27`, `${bb}:bp27`, RED);
    b.wire(`${bb}:j28`, `${bb}:bn28`, BLACK);
    b.wire(`${bb}:j26`, 'uno:2', GREEN);
    railPower(b, bb);
    const code = `// Push button toggle: each press turns the LED on or off

${aligned([
  ['int buttonPin = 2;'],
  ['int ledPin = 8;'],
  [''],
  ['bool ledOn = false;', 'is the LED on?'],
  ['int lastButton = LOW;', 'the last reading'],
  [''],
  ['void setup() {'],
  ['  pinMode(buttonPin, INPUT);'],
  ['  pinMode(ledPin, OUTPUT);'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  int button = digitalRead(buttonPin);'],
  ['  if (button == HIGH && lastButton == LOW) {', 'just pressed'],
  ['    ledOn = !ledOn;', 'flip it'],
  ['    digitalWrite(ledPin, ledOn ? HIGH : LOW);'],
  ['    delay(50);', 'ignore bounce'],
  ['  }'],
  ['  lastButton = button;'],
  ['}'],
])}
`;
    return project(b, 'Push button toggle', code, { led, button });
  },

  c06() {
    const b = new Builder();
    const buzzer = b.part('buzzer', 440, 175);
    b.wire(`${buzzer}:1`, 'uno:GND.1', BLACK, mid);
    b.wire(`${buzzer}:2`, 'uno:8', ORANGE, mid);
    const code = `// Melody: plays "Twinkle, Twinkle, Little Star" on the passive buzzer

#define NOTE_C4 262
#define NOTE_D4 294
#define NOTE_E4 330
#define NOTE_F4 349
#define NOTE_G4 392
#define NOTE_A4 440

int buzzerPin = 8;
int melody[] = {
  NOTE_C4, NOTE_C4, NOTE_G4, NOTE_G4, NOTE_A4, NOTE_A4, NOTE_G4,
  NOTE_F4, NOTE_F4, NOTE_E4, NOTE_E4, NOTE_D4, NOTE_D4, NOTE_C4
};
int durations[] = {   // milliseconds
  400, 400, 400, 400, 400, 400, 800,
  400, 400, 400, 400, 400, 400, 800
};
int notes = 14;

void setup() {
}

${aligned([
  ['void loop() {'],
  ['  for (int i = 0; i < notes; i++) {'],
  ['    tone(buzzerPin, melody[i], durations[i]);', 'play the note'],
  ['    delay(durations[i] + 50);', 'note + short gap'],
  ['  }'],
  ['  delay(1000);', 'pause, then repeat'],
  ['}'],
])}
`;
    return project(b, 'Melody on a passive buzzer', code, { buzzer });
  },

  c07() {
    const b = new Builder();
    const bb = breadboard(b);
    const ids = trafficLights(b, bb);
    // Button module plugged in at OUT f25, VCC f26, GND f27; buzzer to the right of the board.
    ids.button = b.onBoard('buttonModule', 'OUT', bb, 'f25');
    b.wire(`${bb}:j26`, `${bb}:bp26`, RED);
    b.wire(`${bb}:j27`, `${bb}:bn27`, BLACK);
    b.wire(`${bb}:j25`, 'uno:3', BLUE);
    railPower(b, bb);
    ids.buzzer = b.part('buzzer', q(64), q(15.25));
    b.wire(`${ids.buzzer}:1`, `${bb}:bn29`, BLACK);
    b.wire(`${ids.buzzer}:2`, 'uno:2', PURPLE, vhv(q(31.5)));
    const code = `// Pedestrian crossing: press the button to cross safely

${aligned([
  ...TRAFFIC_PINS,
  ['int buttonPin = 3;', 'push button'],
  ['int buzzerPin = 2;', 'passive buzzer'],
  [''],
  ['void setup() {'],
  ['  pinMode(redPin, OUTPUT);'],
  ['  pinMode(yellowPin, OUTPUT);'],
  ['  pinMode(greenPin, OUTPUT);'],
  ['  pinMode(buttonPin, INPUT);'],
  ['  digitalWrite(greenPin, HIGH);', 'cars start on green'],
  ['}'],
  [''],
  ['void loop() {'],
  ['  if (digitalRead(buttonPin) == HIGH) {', 'someone wants to cross'],
  ['    delay(1000);'],
  ['    digitalWrite(greenPin, LOW);', 'yellow: cars slow down'],
  ['    digitalWrite(yellowPin, HIGH);'],
  ['    delay(2000);'],
  ['    digitalWrite(yellowPin, LOW);', 'red: people can cross'],
  ['    digitalWrite(redPin, HIGH);'],
  ['    for (int i = 0; i < 10; i++) {', 'beep: safe to cross'],
  ['      tone(buzzerPin, 1000, 200);'],
  ['      delay(500);'],
  ['    }'],
  ['    digitalWrite(redPin, LOW);', 'back to green'],
  ['    digitalWrite(greenPin, HIGH);'],
  ['  }'],
  ['}'],
])}
`;
    return project(b, 'Pedestrian crossing', code, ids);
  },
};
