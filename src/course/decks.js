// The illustrated slides of every class: the words of the printed handout (module-1.js and
// more-lessons.js), the pictures chosen in deck-plans.js, and the circuit and code of the lesson.
// Class 2 is written out by hand. What each kind of slide needs is in slides.js.
import { BLOCKS, cards, handSteps } from './blocks.js';
import { SPOTS } from './circuit-spots.js';
import { PLANS } from './deck-plans.js';
import { MODULE_1 } from './module-1.js';
import { MORE } from './more-lessons.js';
import { lcd } from './slide-figures.js';
import { partPicture } from './slide-pictures.js';

const part = (name) => `/course/parts/${name}.svg`;

const BY_HAND = {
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

const names = (list) => list.split(' ~ ');
const block = ([name, sub, tone], art) => ({ art, name, sub, tone });

// ---------------------------------------------------------------- Building

/** The id of the part or wire that stands for each block of blocks.js. */
const BLOCK_PART = { power: '5v', button: 'buttonModule', ir: 'irSensor', dht: 'dht11', lcdOnly: 'lcd' };

/** Building slides: as many steps on each as there is room for beside the picture. */
function buildSlides(id, words, plan) {
  const { size, at } = SPOTS[id];
  const steps = plan.steps ?? (words.blocks ? handSteps(words) : words.steps.slice(1)); // without "Keep the Arduino unplugged"
  const ids = plan.build ?? words.blocks?.map(([name]) => BLOCK_PART[name] ?? name);
  // On a wire: its middle. On a part: just inside its top left corner.
  const spot = ([x, y, w, h]) => (w ? [x + Math.min(w * 0.1, 0.02), y + Math.min(h * 0.1, 0.02)] : [x, y]);
  const all = steps.map((text, i) => ({ n: i + 1, text, at: plan.spots?.[i] ?? spot(at[ids[i]]) }));
  const room = size[0] > size[1] ? 360 : 480; // letters that fit beside the picture
  const letters = (from, to) => steps.slice(from, to).join('').replace(/<[^>]+>/g, '').length;
  let pages = 1, per = all.length;
  while (per > 1 && (per > 4 || [...Array(pages).keys()].some((p) => letters(p * per, (p + 1) * per) > room))) per = Math.ceil(all.length / ++pages);
  const title = words.buildTitle ?? 'Build the circuit';
  return [...Array(pages).keys()].map((p) => ({
    kind: 'build', title: pages > 1 ? `${title} (${p + 1} of ${pages})` : title, img: `/course/${id}/circuit.png`, size,
    steps: all.slice(p * per, (p + 1) * per), done: all.slice(0, p * per), foot: plan.foot ?? 'Keep the USB cable unplugged.',
  }));
}

// ---------------------------------------------------------------- Code

const PAGE = 18, NOTES = 7; // at most, on one slide: lines of code, notes beside them

/** What to say about a line that has no comment of its own. */
const EXPLAIN = [
  [/^#include <(Wire|LiquidCrystal)/, 'Libraries for the LCD'],
  [/^#include <DHT/, 'Library for the DHT11'],
  [/^#include <Servo/, 'Library for the servo'],
  [/^#include <Stepper/, 'Library for the stepper motor'],
  [/pinMode\((\w+), OUTPUT\)/, (m) => `<b>${m[1]}</b> is an output`],
  [/pinMode\((\w+), INPUT\)/, (m) => `<b>${m[1]}</b> is an input`],
  [/lcd\.init\(/, 'Start the LCD'],
  [/lcd\.backlight\(/, 'Turn on its light'],
  [/dht\.begin\(/, 'Start the DHT11'],
  [/Serial\.begin\(/, 'Start the Serial Monitor'],
  [/\.attach\((\d+)\)/, (m) => `The servo is on <b>pin ${m[1]}</b>`],
  [/tone\(buzzerPin, notes?\[/, 'Play this note'],
  [/= dht\.readTemperature/, 'Read the temperature'],
  [/= dht\.readHumidity/, 'Read the humidity'],
  [/= readDistance\(/, 'Measure the distance'],
  [/= readSoil\(/, 'Read the soil'],
  [/showPage\("/, 'Show one page'],
  [/^ +lcd\.clear\(/, 'Clear the screen'],
  [/lcd\.setCursor\((\d+), 1\)/, 'Go to the second row'],
  [/(\w+) = !\1;/, (m) => `Flip <b>${m[1]}</b>`],
  [/^(int|bool|Servo|DHT|LiquidCrystal_I2C|Stepper) (\w+Pin|\w+Power) = (\w+);/, (m) => `<b>${m[2]}</b> is pin ${m[3]}`],
  [/digitalWrite\(trigPin, HIGH/, 'Start the ping'],
  [/digitalWrite\(trigPin, LOW/, 'End the ping'],
  [/digitalWrite\((\w+), HIGH\)/, (m) => `<b>${m[1]}</b> on`],
  [/digitalWrite\((\w+), LOW\)/, (m) => `<b>${m[1]}</b> off`],
  [/lcd\.print\("Twinkle/, 'Song 0'],
  [/lcd\.print\("Ode/, 'Song 1'],
  [/lcd\.print\("Jingle/, 'Song 2'],
  [/digit = map/, 'The knob gives a digit, 0 to 9'],
  [/digit != secret/, 'A wrong digit'],
  [/place == 3/, 'Three digits: check the result'],
  [/\w+\+\+;/, 'Add 1'],
  [/last\w* = (now|button);/, 'Remember this reading'],
  [/analogWrite\((\w+), brightness/, 'Set the brightness'],
  [/(servo|pointer)\.write\(/, 'Move the servo'],
  [/angle = map/, 'Change the reading into an angle'],
  [/moisture = map/, 'Change the reading into percent'],
  [/bars = constrain/, 'From 0 to 16 blocks'],
  [/= analogRead\(/, 'Read the sensor'],
  [/= digitalRead\(buttonPin/, 'Read the button'],
  [/Serial\.println\(/, 'Show the number on the computer'],
  [/^ +delay\((\d+)\)/, (m) => (m[1] >= 1000 ? `Wait ${m[1] / 1000} second${m[1] === '1000' ? '' : 's'}` : `Wait ${m[1]} ms`)],
];

const asHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const sentence = (t) => asHtml(t[0].toUpperCase() + t.slice(1));

/** The sketch without its comments: [{ line, note }], the comments turned into notes. */
function annotate(code) {
  const out = [];
  let waiting = null; // a comment on a line of its own belongs to the next line
  for (const raw of code.trim().split('\n').slice(/^\/\//.test(code.trim()) ? 1 : 0)) {
    const own = /^\s*\/\/ ?(.*)$/.exec(raw);
    if (own) { waiting = own[1]; continue; }
    const [, line, comment] = /^(.*?)(?:\s*\/\/ ?(.*))?$/.exec(raw);
    const said = [waiting, comment].filter(Boolean).map(sentence).join('. ');
    out.push({ line: line.trimEnd(), note: said || null });
    waiting = null;
  }
  while (out[0] && !out[0].line) out.shift();
  return out;
}

/** Splits a long sketch where a reader would: between functions, or at an empty line inside one. */
function pagesOf(rows) {
  const pages = [];
  let rest = rows;
  while (rest.length > PAGE) {
    let cut = 0, inside = 0;
    for (let i = 4; i <= PAGE; i++) {
      if (rest[i].line) continue;
      if (/^}/.test(rest[i - 1].line) || /^(void|int|float) \w+\(/.test(rest[i + 1]?.line ?? '')) cut = i;
      else inside = i;
    }
    // A good place near the start would leave a nearly empty slide.
    if (cut < 5 && inside > cut) cut = inside;
    if (!cut) cut = PAGE;
    pages.push(rest.slice(0, cut));
    rest = rest.slice(cut);
    while (rest[0] && !rest[0].line) rest = rest.slice(1);
  }
  if (rest.length) pages.push(rest);
  return pages;
}

function codeSlides(code) {
  const pages = pagesOf(annotate(code));
  return pages.map((rows, p) => {
    const notes = rows.map((r, i) => r.note && { line: i + 1, text: r.note }).filter(Boolean);
    // Short of notes: explain some of the other lines too, each thing once.
    const said = new Set();
    for (const [i, r] of rows.entries()) {
      if (notes.length >= NOTES) break;
      if (r.note) continue;
      const rule = EXPLAIN.find(([test]) => test.test(r.line));
      if (!rule) continue;
      const text = typeof rule[1] === 'string' ? rule[1] : rule[1](rule[0].exec(r.line));
      if (said.has(text)) continue;
      said.add(text);
      notes.push({ line: i + 1, text });
    }
    return {
      kind: 'code', title: pages.length > 1 ? `Write the code (${p + 1} of ${pages.length})` : 'Write the code',
      code: rows.map((r) => r.line).join('\n'), notes: notes.sort((a, b) => a.line - b.line),
    };
  });
}

// ---------------------------------------------------------------- The whole deck

export function deckOf(id, { number, module }, project) {
  if (BY_HAND[id]) return BY_HAND[id];
  const words = MODULE_1[id] ?? MORE[id], plan = PLANS[id];
  const chain = (title, d, pictures, foot) => ({ kind: 'chain', title, blocks: d.chain.map((b, i) => block(b, pictures[i])), labels: d.labels, plain: d.plain, foot });

  return [
    { kind: 'cover', kicker: `${module} · Lesson ${number} · Arduino Uno`, title: words.headline, lead: words.lead, art: plan.cover, panel: true },
    { kind: 'cards', title: 'Where have you seen it?', cards: plan.seen.map(([art, name]) => ({ art, name })), foot: plan.point },
    { kind: 'cards', title: 'What you need', cards: (words.parts ?? cards(words)).map(([kind, name]) => ({ art: partPicture(kind), name, wide: kind === 'uno' })) },
    chain('The big picture', words.picture, names(plan.big)),
    ...words.know.map(([diagram, sentence], i) => {
      const [title, art] = plan.know[i];
      return typeof art === 'function' ? { kind: 'figure', title, art, foot: sentence } : diagram.chain ? chain(title, diagram, names(art), sentence) : { kind: 'cards', title, cards: names(art).map((a) => ({ art: a, name: '' })), foot: sentence };
    }),
    ...buildSlides(id, words, plan),
    chain(words.path[0], words.path[1], names(plan.path)),
    { kind: 'flow', title: 'What the program does', steps: words.flow.flow.map(([name, sub, tone]) => ({ name, sub, tone })), back: words.flow.back, note: words.flow.note, art: plan.flow ?? plan.cover },
    ...codeSlides(project().code),
    ...(plan.screen ? [{ kind: 'figure', title: 'What you should see', art: () => lcd(plan.screen), foot: words.see }] : []),
    { kind: 'levels', title: 'Your challenge', levels: ['Easy', 'Medium', 'Hard'].map((name, i) => ({ name, text: words.challenge[i], art: names(plan.try)[i] })) },
    { kind: 'cards', title: 'Check yourself', numbered: true, cards: words.quiz.map((name, i) => ({ art: names(plan.ask)[i], name: asHtml(name) })) },
  ];
}
