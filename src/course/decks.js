// Illustrated slides. A class listed here uses these instead of plain title-and-points slides.
// The same words and pictures as its printed handout. What each kind needs is in slides.js.
const part = (name) => `/course/parts/${name}.svg`;

export const DECKS = {
  c02: [
    { kind: 'cover', kicker: 'Module 1 · Lesson 2 · Arduino Uno', title: 'Make a light blink', lead: 'Build your first circuit on a breadboard and control it with code.', art: 'ledLit' },
    {
      kind: 'cards', title: 'Where have you seen it?',
      cards: [{ art: 'charger', name: 'A phone charger' }, { art: 'vehicle', name: 'A vehicle indicator' }, { art: 'router', name: 'A Wi-Fi router' }],
      foot: 'Something inside each one decides <b>when the light is on</b>. Today you write that decision.',
    },
    {
      kind: 'cards', title: 'What you need',
      cards: [
        { img: part('uno'), name: 'Arduino Uno', sub: 'and USB cable', wide: true },
        { art: 'breadboardPart', name: 'Breadboard' },
        { img: part('led-red'), name: 'Red LED' },
        { img: part('resistor-330'), name: '330 Ω resistor', sub: 'orange, orange, brown' },
        { art: 'wires', name: '3 jumper wires' },
      ],
    },
    {
      kind: 'chain', title: 'The big picture',
      blocks: [
        { art: 'laptop', name: 'Computer', sub: 'your code' },
        { img: part('uno'), name: 'Arduino Uno', sub: 'runs the code', tone: 'dark' },
        { art: 'ledFromPin', name: 'LED', sub: 'gives light', tone: 'warm' },
      ],
      labels: ['USB cable', 'pin 13: on / off'],
    },
    { kind: 'figure', title: 'Inside the breadboard', art: 'breadboard' },
    { kind: 'figure', title: 'An LED works one way only', art: 'ledLegs' },
    {
      kind: 'compare', title: 'Why do we need a resistor?',
      sides: [
        { good: false, art: 'withoutResistor', name: 'No resistor', text: 'Too much current: the LED can burn.' },
        { good: true, art: 'withResistor', name: 'With a resistor', text: 'Less current: the LED is safe.' },
      ],
    },
    {
      kind: 'build', title: 'Build the circuit', img: '/course/c02/circuit.png', size: [939, 1306], show: 870,
      // `at` is where the number sits on the picture, in the picture's own pixels.
      steps: [
        { at: [598, 205], text: 'LED: <b>long leg in f18</b>, short leg in f17' },
        { at: [430, 284], text: '330 Ω resistor from <b>g11 to g17</b>' },
        { at: [296, 440], text: 'Black wire from <b>j11</b> to the blue (−) rail' },
        { at: [354, 612], text: 'Black wire from <b>GND</b> to the same rail' },
        { at: [588, 600], text: 'Wire from <b>pin 13</b> to <b>j18</b>' },
      ],
      foot: 'Keep the USB cable unplugged.',
    },
    {
      kind: 'chain', title: 'Where the current goes',
      blocks: [
        { art: 'pin', name: 'Pin 13', sub: 'gives 5 V' },
        { art: 'ledFromPin', name: 'LED', sub: 'lights up', tone: 'warm' },
        { img: part('resistor-330'), name: 'Resistor', sub: 'limits the current' },
        { art: 'ground', name: 'GND', sub: 'back to the board', tone: 'dark' },
      ],
    },
    { kind: 'figure', title: 'HIGH and LOW', art: 'highLow' },
    {
      kind: 'flow', title: 'What the program does',
      steps: [
        { name: 'setup()', sub: 'runs once', tone: 'dark' },
        { name: 'LED on', sub: 'HIGH', tone: 'warm', on: 'first' },
        { name: 'Wait', sub: '1 second', on: 'first' },
        { name: 'LED off', sub: 'LOW', tone: 'grey', on: 'second' },
        { name: 'Wait', sub: '1 second', on: 'second' },
      ],
      back: 1, note: 'loop(): go back and do it again, forever', art: 'ledLit',
    },
    {
      kind: 'code', title: 'Write the code',
      code: `int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  delay(1000);
  digitalWrite(ledPin, LOW);
  delay(1000);
}`,
      notes: [
        { line: 1, text: 'The LED is on <b>pin 13</b>' },
        { line: 4, text: 'Pin 13 is an <b>output</b>' },
        { line: 8, text: 'LED <b>on</b>' },
        { line: 9, text: 'Wait <b>1 second</b> (1000 ms)' },
        { line: 10, text: 'LED <b>off</b>' },
        { line: 11, text: 'Wait again, then repeat' },
      ],
    },
    {
      kind: 'levels', title: 'Your challenge',
      levels: [
        { name: 'Easy', text: 'Make the LED blink faster.', rows: [[[1, 1], [0, 1], [1, 1], [0, 1], [1, 1], [0, 1], [1, 1], [0, 1]]] },
        { name: 'Medium', text: 'Two short blinks, then a pause.', rows: [[[1, 1], [0, 1], [1, 1], [0, 4], [1, 1], [0, 1], [1, 1], [0, 4]]] },
        { name: 'Hard', text: 'Add a second LED that takes turns with the first.', rows: [[[1, 1], [0, 1], [1, 1], [0, 1]], [[0, 1], ['#22a06b', 1], [0, 1], ['#22a06b', 1]]] },
      ],
    },
    {
      kind: 'cards', title: 'Check yourself', numbered: true,
      cards: [
        { art: 'led', name: 'Which LED leg goes towards the pin?' },
        { img: part('resistor-330'), name: 'Why do we use a resistor?' },
        { code: 'delay(500);', name: 'What does this line do?' },
      ],
    },
  ],
};
