// A lesson's notes on the website: the same words, diagrams and code as its printed handout
// (scripts/make-handout.mjs), laid out for a screen. Challenge and quiz have tabs of their own.
import { h } from '../ui/dialogs.js';
import { draw } from '../course/handout-draw.js';
import { cards, handSteps } from '../course/blocks.js';
import { MODULE_1_CODE } from '../course/module-1-code.js';
import { icon } from '../ui/icons.js';

/** Lesson text holds a little markup such as <b>; it is ours, never typed by a visitor. */
const rich = (tag, html, cls) => Object.assign(document.createElement(tag), { innerHTML: html, className: cls ?? '' });
const svg = (d, width) => rich('div', draw(d, width), 'diagram');
const list = (tag, items, cls) => h(tag, cls, ...items.map((t) => rich('li', t)));
/** One part of the notes, with its number in the margin. */
const part = (title, cls, ...body) => h('section', `note ${cls ?? ''}`, h('h2', null, title), ...body);

/** The same wording as the handout's "Send it to the board". */
const upload = (L) => [
  'Connect the Arduino to the computer with the USB cable.',
  'Open the Arduino IDE.',
  ...(L.libraries ? [`Open <b>Tools → Manage Libraries</b> and install ${L.libraries.map((l) => `<b>${l}</b>`).join(' and ')}. ${L.libraries.includes('DHT sensor library') ? 'If it asks, choose <b>Install all</b>.' : 'You do this only once.'}`] : []),
  'Choose <b>Tools → Board → Arduino Uno</b>.',
  'Choose your port under <b>Tools → Port</b>.',
  'Click <b>Verify</b>, then <b>Upload</b>, and wait for “Done uploading”.',
];

function codeBox(code) {
  const pre = h('pre', null);
  // Comments in a softer colour, as on the handout.
  pre.innerHTML = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\/\/.*$/gm, '<i>$&</i>');
  const copy = h('button', 'copy', 'Copy');
  copy.type = 'button';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select and copy';
    }
    setTimeout(() => (copy.textContent = 'Copy'), 1800);
  };
  return h('div', 'code', copy, pre);
}

/** The notes of one lesson. `pdf` is the handout link. */
export function notes(L, pdf) {
  const code = (L.code ?? MODULE_1_CODE[L.id] ?? '').trim();
  const steps = L.steps && typeof L.steps[0] === 'string' ? L.steps : L.handSteps ?? ['Keep the Arduino unplugged while you build.', ...handSteps(L)];
  const parts = (L.parts ?? cards(L)).map((p) => p[1]);
  const shot = Object.assign(h('img'), { src: `/course/${L.id}/circuit.png`, alt: `The finished circuit of lesson ${L.number}`, loading: 'lazy' });
  const download = Object.assign(h('a', 'btn ghost small', rich('span', icon('download', 16)), 'Download as PDF'), { href: pdf, target: '_blank' });
  download.rel = 'noopener';

  return h(
    'div',
    'notes',
    h('div', 'notes-head', h('div', null, h('b', null, 'Lesson notes'), h('span', null, 'The same as the printed handout.')), download),
    part('Where have you seen it?', 'story', rich('p', L.example)),
    h('div', 'pair',
      part('By the end you can', 'goals', list('ul', L.goals, 'ticks')),
      part('You need', 'kit', list('ul', parts, 'kit-list'))),
    L.picture && part('The big picture', 'wide', svg(L.picture, 680)),
    L.know && part('Two things to know first', null, h('div', 'pair', ...L.know.map(([d, text]) => h('div', 'box', svg(d, 300), rich('p', text))))),
    part(L.buildTitle ?? 'Build the circuit', 'build', h('div', 'build-grid', h('figure', 'shot', shot), h('div', null, h('h3', null, 'Steps'), list('ol', steps, 'steps')))),
    L.path && part(L.path[0], 'wide', svg(L.path[1], 680)),
    L.flow && part('What the program does', 'wide', svg(L.flow, 680)),
    code && part('Write the code', null, codeBox(code)),
    part('Send it to the board', null, list('ol', upload(L), 'steps'), h('p', 'muted', 'No kit? Build and run the same circuit in the simulator.')),
    part('What you should see', 'see', rich('p', L.see)),
    part('How it works', null, list('ul', L.how)),
    h('div', 'pair',
      part('If it does not work', 'warn', list('ul', L.fix)),
      part('Stay safe', 'warn', list('ul', L.safe))),
    h('div', 'notes-foot', h('span', null, 'Want it on paper? The handout has the same notes, with space for your answers.'), download.cloneNode(true)),
  );
}
