// Lesson content. One entry per class: the slides you explain with, and the steps a learner
// (or the teacher, while recording) builds through.
//
// A slide is either { title, points: [...] } or { img: '/course/c02/slide-01.png' }
// (put exported slide images in public/course/<class>/).
// A step shows the circuit built so far: `parts` and `wires` it ADDS, and which `code` is shown.
import { CIRCUITS } from './circuits.js';

const SETUP_ONLY = `int ledPin = 8;              // the LED is on pin 8

void setup() {
  pinMode(ledPin, OUTPUT);   // pin 8 is an output
}

void loop() {

}
`;

const EMPTY = `void setup() {

}

void loop() {

}
`;

export const LESSONS = {
  c02: {
    number: 2,
    title: 'LED on a breadboard',
    circuit: () => CIRCUITS.c02(),
    serial: false,
    // Sample slides: replace with your deck.
    slides: [
      { title: 'LED on a breadboard', points: ['Class 2', 'Build your first circuit outside the board'] },
      { title: 'What you need', points: ['Arduino Uno', 'Breadboard', '1 red LED', '1 resistor, 220 Ω', '3 jumper wires'] },
      { title: 'The breadboard', points: ['The 5 holes in a column are connected', 'The middle gap separates the two halves', 'The long rails carry power and ground'] },
      { title: 'The LED', points: ['It works in one direction only', 'Long leg (anode) goes towards the pin', 'Short leg (cathode) goes towards ground'] },
      { title: 'Why a resistor?', points: ['It limits the current', 'Without it the LED can burn out'] },
      { title: 'The circuit', points: ['Pin 8 → LED → 220 Ω → GND'] },
      { title: 'The code', points: ['pinMode makes pin 8 an output', 'digitalWrite turns it on and off', 'delay waits, in milliseconds'] },
      { title: 'Your challenge', points: ['Make the LED blink 5 times faster'] },
    ],
    steps: [
      { title: 'Start with the board', text: 'You have an Arduino Uno and a breadboard. Nothing is connected yet.', code: EMPTY, start: true },
      { title: 'Add the LED', text: 'Drag an LED onto the breadboard. Put its long leg (anode) in hole f18 and its short leg in f17.', parts: ['led2'] },
      { title: 'Add the resistor', text: 'Place a 220 Ω resistor from g11 to g17, so one end shares a column with the LED’s short leg.', parts: ['resistor3'] },
      { title: 'Resistor to the ground rail', text: 'Connect a black wire from j11 to the blue (–) rail below it.', wires: ['w1'] },
      { title: 'Ground to the Arduino', text: 'Connect a black wire from a GND pin on the Uno to the same (–) rail.', wires: ['w3'] },
      { title: 'Signal wire', text: 'Connect a wire from digital pin 8 to hole j18, the LED’s long-leg column.', wires: ['w2'] },
      { title: 'Set up the pin', text: 'In the code, name the pin and make it an output inside setup().', code: SETUP_ONLY },
      { title: 'Make it blink', text: 'Inside loop(), turn the LED on, wait a second, turn it off and wait again.', code: 'full' },
      { title: 'Run it', text: 'Press Start Simulation. The LED should blink once every two seconds. Then try the challenge: make it blink faster.' },
    ],
  },
};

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
