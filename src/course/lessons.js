// Lesson content. One entry per class: the slides you explain with, and the steps a learner
// (or the teacher, while recording) builds through.
//
// A slide is either { title, points: [...] } or { img: '/course/c02/slide-01.png' }
// (put exported slide images in public/course/<class>/).
// A step shows the circuit built so far: `parts` and `wires` it ADDS, and which `code` is shown.
import { CIRCUITS } from './circuits.js';
import { MORE } from './more-lessons.js';
import { MORE_CIRCUITS } from './more-circuits.js';
import { cards, pinList, tidy, wiringSteps } from './blocks.js';

const SETUP_ONLY = `int ledPin = 13;             // the LED is on pin 13

void setup() {
  pinMode(ledPin, OUTPUT);   // pin 13 is an output
}

void loop() {

}
`;

const EMPTY = `void setup() {

}

void loop() {

}
`;

const RUN = (text) => ({ title: 'Run it', text });
const start = (text) => ({ title: 'Start with the board', text, code: EMPTY, start: true });
const sketch = (top, setup = '', loop = '') => `${top ? `${top}\n\n` : ''}void setup() {\n${setup}\n}\n\nvoid loop() {\n${loop}\n}\n`;

const TRAFFIC_TOP = `int redPin = 8;
int yellowPin = 9;
int greenPin = 10;`;
const TRAFFIC_SETUP = `  pinMode(redPin, OUTPUT);
  pinMode(yellowPin, OUTPUT);
  pinMode(greenPin, OUTPUT);`;

/** The wiring steps of the three lights (classes 3 and 7). */
const LIGHT_STEPS = [
  { title: 'Green light: LED and resistor', text: 'Place a green LED with its long leg in f3 and short leg in f2. Put a 220 Ω resistor from g2 to g8.', parts: ['led2', 'resistor3'] },
  { title: 'Green light: wires', text: 'Black wire from j8 to the (–) rail. Then a wire from pin 10 to j3.', wires: ['w1', 'w2'] },
  { title: 'Yellow light: LED and resistor', text: 'Place a yellow LED with its long leg in f10 and short leg in f9. Put a 220 Ω resistor from g9 to g15.', parts: ['led4', 'resistor5'] },
  { title: 'Yellow light: wires', text: 'Black wire from j15 to the (–) rail. Then a wire from pin 9 to j10.', wires: ['w3', 'w4'] },
  { title: 'Red light: LED and resistor', text: 'Place a red LED with its long leg in f17 and short leg in f16. Put a 220 Ω resistor from g16 to g22.', parts: ['led6', 'resistor7'] },
  { title: 'Red light: wires', text: 'Black wire from j22 to the (–) rail. Then a wire from pin 8 to j17.', wires: ['w5', 'w6'] },
  { title: 'Ground to the Arduino', text: 'Connect a black wire from a GND pin on the Uno to the (–) rail. All three lights share it.', wires: ['w7'] },
];

/** One light of the chaser (class 4): LED, resistor, ground wire and signal wire. */
const chaserStep = (n, pin, col, row, ids, wires) => ({
  title: `LED ${n} on pin ${pin}`,
  text: `LED long leg in f${col}, short leg in f${col - 1}. 220 Ω resistor from ${row}${col - 1} to ${row}${col + 5}. Black wire from j${col + 5} to the (–) rail, and pin ${pin} to j${col}.`,
  parts: ids,
  wires,
});

const MODULE_1 = {
  c02: {
    number: 2,
    title: 'LED & Breadboard',
    circuit: () => CIRCUITS.c02(),
    serial: false,
    // Sample slides: replace with your deck.
    slides: [
      { title: 'LED on a breadboard', points: ['Class 2', 'Build your first circuit outside the board'] },
      { title: 'What you need', points: ['Arduino Uno', 'Breadboard', '1 red LED', '1 resistor, 330 Ω', '3 jumper wires'] },
      { title: 'The breadboard', points: ['The 5 holes in a column are connected', 'The middle gap separates the two halves', 'The long rails carry power and ground'] },
      { title: 'The LED', points: ['It works in one direction only', 'Long leg (anode) goes towards the pin', 'Short leg (cathode) goes towards ground'] },
      { title: 'Why a resistor?', points: ['It limits the current', 'Without it the LED can burn out'] },
      { title: 'The circuit', points: ['Pin 13 → LED → 330 Ω → GND'] },
      { title: 'The code', points: ['pinMode makes pin 13 an output', 'digitalWrite turns it on and off', 'delay waits, in milliseconds'] },
      { title: 'Your challenge', points: ['Make the LED blink 5 times faster'] },
    ],
    steps: [
      { title: 'Start with the board', text: 'You have an Arduino Uno and a breadboard. Nothing is connected yet.', code: EMPTY, start: true },
      { title: 'Add the LED', text: 'Drag an LED onto the breadboard. Put its long leg (anode) in hole f18 and its short leg in f17.', parts: ['led2'] },
      { title: 'Add the resistor', text: 'Place a 330 Ω resistor from g11 to g17, so one end shares a column with the LED’s short leg.', parts: ['resistor3'] },
      { title: 'Resistor to the ground rail', text: 'Connect a black wire from j11 to the blue (–) rail below it.', wires: ['w1'] },
      { title: 'Ground to the Arduino', text: 'Connect a black wire from a GND pin on the Uno to the same (–) rail.', wires: ['w3'] },
      { title: 'Signal wire', text: 'Connect a wire from digital pin 13 to hole j18, the LED’s long-leg column.', wires: ['w2'] },
      { title: 'Set up the pin', text: 'In the code, name the pin and make it an output inside setup().', code: SETUP_ONLY },
      { title: 'Make it blink', text: 'Inside loop(), turn the LED on, wait a second, turn it off and wait again.', code: 'full' },
      { title: 'Run it', text: 'Press Start Simulation. The LED should blink once every two seconds. Then try the challenge: make it blink faster.' },
    ],
  },

  c03: {
    number: 3,
    title: 'Traffic Light',
    circuit: () => CIRCUITS.c03(),
    slides: [
      { title: 'Traffic Light', points: ['Class 3', 'Three LEDs that take turns'] },
      { title: 'What you need', points: ['Arduino Uno and breadboard', 'Green, yellow and red LEDs', '3 resistors, 220 Ω', '7 jumper wires'] },
      { title: 'One pin for each light', points: ['Green → pin 10', 'Yellow → pin 9', 'Red → pin 8', 'All share one ground'] },
      { title: 'The order', points: ['Green: go', 'Yellow: get ready to stop', 'Red: stop', 'Then start again'] },
      { title: 'The code', points: ['loop() runs from top to bottom, again and again', 'delay() decides how long each light stays on'] },
      { title: 'Your challenge', points: ['Turn red and yellow on together before green'] },
    ],
    steps: [
      start('You have an Arduino Uno and a breadboard. You will build the lights one at a time.'),
      ...LIGHT_STEPS,
      { title: 'Set up the pins', text: 'Name the three pins and make each one an output.', code: sketch(TRAFFIC_TOP, TRAFFIC_SETUP) },
      {
        title: 'Green first', text: 'In loop(), turn green on, wait 3 seconds and turn it off.',
        code: sketch(TRAFFIC_TOP, TRAFFIC_SETUP, `  digitalWrite(greenPin, HIGH);\n  delay(3000);\n  digitalWrite(greenPin, LOW);`),
      },
      { title: 'Then yellow and red', text: 'Do the same for yellow (1 second) and red (3 seconds).', code: 'full' },
      RUN('Press Start Simulation. The lights should go green, yellow, red, and repeat.'),
    ],
  },

  c04: {
    number: 4,
    title: 'LED Chaser',
    circuit: () => CIRCUITS.c04(),
    slides: [
      { title: 'LED Chaser', points: ['Class 4', 'A light that runs along a row'] },
      { title: 'What you need', points: ['Arduino Uno and breadboard', '5 red LEDs', '5 resistors, 220 Ω', '11 jumper wires'] },
      { title: 'A list of pins', points: ['An array holds many values under one name', 'ledPins[0] is the first one', 'Counting starts at 0'] },
      { title: 'The for loop', points: ['Repeats lines for you', 'i goes 0, 1, 2, 3, 4', 'ledPins[i] picks a different LED each time'] },
      { title: 'Your challenge', points: ['Make the light run back again'] },
    ],
    steps: [
      start('You have an Arduino Uno and a breadboard. You will add five LEDs, one by one.'),
      chaserStep(1, 6, 6, 'g', ['led2', 'resistor3'], ['w1', 'w2']),
      chaserStep(2, 5, 10, 'h', ['led4', 'resistor5'], ['w3', 'w4']),
      chaserStep(3, 4, 14, 'g', ['led6', 'resistor7'], ['w5', 'w6']),
      chaserStep(4, 3, 18, 'h', ['led8', 'resistor9'], ['w7', 'w8']),
      chaserStep(5, 2, 22, 'g', ['led10', 'resistor11'], ['w9', 'w10']),
      { title: 'Ground to the Arduino', text: 'Connect a black wire from a GND pin on the Uno to the (–) rail.', wires: ['w11'] },
      { title: 'List the pins', text: 'Put the five pin numbers in an array.', code: sketch(`int ledPins[] = {2, 3, 4, 5, 6};\nint count = 5;`) },
      {
        title: 'Make them all outputs', text: 'Use a for loop in setup() instead of five pinMode lines.',
        code: sketch(`int ledPins[] = {2, 3, 4, 5, 6};\nint count = 5;`, `  for (int i = 0; i < count; i++) {\n    pinMode(ledPins[i], OUTPUT);\n  }`),
      },
      { title: 'Chase', text: 'In loop(), turn each LED on, wait a moment and turn it off.', code: 'full' },
      RUN('Press Start Simulation and watch the light run along the row.'),
    ],
  },

  c05: {
    number: 5,
    title: 'Push Button',
    circuit: () => CIRCUITS.c05(),
    slides: [
      { title: 'Push Button', points: ['Class 5', 'Your first input'] },
      { title: 'What you need', points: ['Arduino Uno and breadboard', 'Button module', '1 red LED and a 220 Ω resistor', '7 jumper wires'] },
      { title: 'Input and output', points: ['The LED is an output: the Arduino controls it', 'The button is an input: the Arduino reads it', 'digitalRead() gives HIGH or LOW'] },
      { title: 'The button module', points: ['+ goes to 5V', '– goes to GND', 'S is the signal: HIGH while pressed'] },
      { title: 'One press, one change', points: ['Remember the last reading', 'Act only when it changes from LOW to HIGH', 'bool holds true or false'] },
      { title: 'Your challenge', points: ['Make the LED blink 3 times on each press'] },
    ],
    steps: [
      start('You have an Arduino Uno and a breadboard. First build the LED, then add the button.'),
      { title: 'LED and resistor', text: 'LED long leg in f18, short leg in f17. 220 Ω resistor from g11 to g17.', parts: ['led2', 'resistor3'] },
      { title: 'LED wires', text: 'Black wire from j11 to the (–) rail, GND to the same rail, and pin 8 to j18.', wires: ['w1', 'w2', 'w3'] },
      { title: 'Add the button', text: 'Plug the button module in with S in f26, + in f27 and – in f28.', parts: ['buttonModule4'] },
      { title: 'Power the rail', text: 'Connect a red wire from 5V to the (+) rail.', wires: ['w7'] },
      { title: 'Button wires', text: 'Red from j27 to (+), black from j28 to (–), and the signal from j26 to pin 2.', wires: ['w4', 'w5', 'w6'] },
      {
        title: 'Set up the pins', text: 'The button is an input and the LED is an output.',
        code: sketch(`int buttonPin = 2;\nint ledPin = 8;`, `  pinMode(buttonPin, INPUT);\n  pinMode(ledPin, OUTPUT);`),
      },
      {
        title: 'Read the button', text: 'Try this first: the LED is on only while you hold the button.',
        code: sketch(`int buttonPin = 2;\nint ledPin = 8;`, `  pinMode(buttonPin, INPUT);\n  pinMode(ledPin, OUTPUT);`, `  int button = digitalRead(buttonPin);\n  digitalWrite(ledPin, button);`),
      },
      { title: 'Make it a switch', text: 'Now each press flips the LED, and it stays that way.', code: 'full' },
      RUN('Press Start Simulation, then click the red button on the module.'),
    ],
  },

  c06: {
    number: 6,
    title: 'Passive Buzzer',
    circuit: () => CIRCUITS.c06(),
    slides: [
      { title: 'Passive Buzzer', points: ['Class 6', 'Make the Arduino play a tune'] },
      { title: 'What you need', points: ['Arduino Uno', 'Passive buzzer', '2 jumper wires'] },
      { title: 'How sound is made', points: ['The pin switches on and off very fast', 'Faster means a higher note', 'The speed is the frequency, in Hz'] },
      { title: 'tone()', points: ['tone(pin, frequency, time)', 'noTone(pin) stops it'] },
      { title: 'A melody', points: ['One array for the notes', 'One array for how long each lasts'] },
      { title: 'Your challenge', points: ['Play your own tune'] },
    ],
    steps: [
      start('You have an Arduino Uno. This class needs no breadboard.'),
      { title: 'Add the buzzer', text: 'Drag a buzzer above the Arduino.', parts: ['buzzer1'] },
      { title: 'Wire it', text: 'One leg to GND, the other to pin 8.', wires: ['w1', 'w2'] },
      { title: 'One note', text: 'Play a single note every second. Turn on Sound in the toolbar to hear it.', code: sketch('int buzzerPin = 8;', '', `  tone(buzzerPin, 262, 400);\n  delay(1000);`) },
      { title: 'The whole tune', text: 'Store the notes and their lengths in arrays and play them with a for loop.', code: 'full' },
      RUN('Turn on Sound, then press Start Simulation.'),
    ],
  },

  c07: {
    number: 7,
    title: 'Project: Pedestrian Crossing',
    circuit: () => CIRCUITS.c07(),
    slides: [
      { title: 'Pedestrian Crossing', points: ['Class 7: project', 'Use everything from Module 1'] },
      { title: 'What it does', points: ['Cars have a green light', 'A person presses the button', 'Yellow, then red for the cars', 'The buzzer beeps: safe to cross'] },
      { title: 'What you need', points: ['Arduino Uno and breadboard', '3 LEDs and 3 resistors', 'Button module', 'Passive buzzer', '13 jumper wires'] },
      { title: 'Plan before you code', points: ['Which parts are inputs?', 'Which are outputs?', 'What happens, in what order?'] },
      { title: 'Your challenge', points: ['Flash the yellow light before going back to green'] },
    ],
    steps: [
      start('Build the traffic light from Class 3 again, then add the button and buzzer.'),
      ...LIGHT_STEPS,
      { title: 'Add the button', text: 'Plug the button module in with S in f25, + in f26 and – in f27.', parts: ['buttonModule8'] },
      { title: 'Power the rail', text: 'Connect a red wire from 5V to the (+) rail.', wires: ['w11'] },
      { title: 'Button wires', text: 'Red from j26 to (+), black from j27 to (–), and the signal from j25 to pin 3.', wires: ['w8', 'w9', 'w10'] },
      { title: 'Add the buzzer', text: 'Place the buzzer to the right of the breadboard.', parts: ['buzzer9'] },
      { title: 'Buzzer wires', text: 'One leg to the (–) rail, the other to pin 2.', wires: ['w12', 'w13'] },
      {
        title: 'Set up, cars on green', text: 'Name the pins, set the outputs and input, and start on green.',
        code: sketch(`${TRAFFIC_TOP}\nint buttonPin = 3;\nint buzzerPin = 2;`, `${TRAFFIC_SETUP}\n  pinMode(buttonPin, INPUT);\n  digitalWrite(greenPin, HIGH);`),
      },
      { title: 'The crossing', text: 'When the button is pressed: yellow, then red with beeps, then green again.', code: 'full' },
      RUN('Press Start Simulation, then press the button and watch the crossing.'),
    ],
  },
};

const plain = (t) => t.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<');

/** A lesson from more-lessons.js, with its steps and slides made from the same description. */
function fromSpec(id, l) {
  const pins = pinList(l);
  return {
    number: l.number,
    module: l.module,
    title: l.title,
    serial: !!l.serial,
    circuit: MORE_CIRCUITS[id],
    slides: [
      { title: plain(l.headline), points: [`Class ${l.number}`, l.lead] },
      { title: 'Where have you seen it?', points: l.example.match(/[^.!?]+[.!?]+/g).map((s) => s.trim()) },
      { title: 'What you will learn', points: l.goals },
      { title: 'What you need', points: cards(l).map(([, name]) => name) },
      ...(pins.length ? [{ title: 'Which pin for what', points: pins }] : []),
      ...(l.know ? [{ title: 'Two things to know first', points: l.know.map(([, text]) => plain(text)) }] : []),
      { title: 'How it works', points: l.how.map(plain) },
      { title: 'Your challenge', points: l.challenge },
    ],
    steps: [
      start(l.blocks.length ? `You have an Arduino Uno${l.blocks[0][0] === 'power' ? ' and a breadboard' : ''}. Nothing is connected yet.` : 'You have an Arduino Uno. This class needs no wires.'),
      ...wiringSteps(l),
      { title: l.firstStep[0], text: l.firstStep[1], code: tidy(l.first) },
      { title: l.fullStep[0], text: l.fullStep[1], code: 'full' },
      RUN(l.run),
    ],
  };
}

/** Every class, in order. */
export const LESSONS = Object.fromEntries(
  [
    ...Object.entries(MODULE_1).map(([id, l]) => [id, { module: 'Module 1', ...l }]),
    ...Object.entries(MORE).map(([id, l]) => [id, fromSpec(id, l)]),
  ].sort(([, a], [, b]) => a.number - b.number),
);

/** The circuit and code as they should look after step `index`. */
export function stepState(lesson, index) {
  const full = lesson.circuit();
  const parts = new Set();
  const wires = new Set();
  let code = '';
  for (const step of lesson.steps.slice(0, index + 1)) {
    step.parts?.forEach((id) => parts.add(id));
    step.wires?.forEach((id) => wires.add(id));
    if (step.code) code = step.code === 'full' ? full.code : step.code;
  }
  // The Uno and the breadboard are there from the start.
  return {
    name: lesson.title,
    code,
    parts: full.parts.filter((p) => p.type === 'uno' || p.type === 'breadboard' || parts.has(p.id)),
    wires: full.wires.filter((w) => wires.has(w.id)),
  };
}
