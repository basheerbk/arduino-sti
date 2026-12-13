// The landing page: the brand, and the module list filled in from the lessons themselves.
import { MODULE_1 } from '../course/module-1.js';
import { MORE } from '../course/more-lessons.js';
import { h } from '../ui/dialogs.js';
import { BRAND } from './brand.js';
import { SETUP_KEY } from './config.js';

for (const e of document.querySelectorAll('[data-name]')) e.textContent = BRAND.name;
for (const e of document.querySelectorAll('[data-line]')) e.textContent = BRAND.line;
document.title = `${BRAND.name} · ${BRAND.line}`;

const lessons = Object.entries({ ...MORE, ...MODULE_1 })
  .map(([id, l]) => ({ id, module: 'Module 1', ...l }))
  .sort((a, b) => a.number - b.number);
document.getElementById('count').textContent = `${lessons.length} lessons, from your first blinking light to your own projects.`;
document.getElementById('teachPicture').src = '/course/c13/circuit.png';

// The moving strip of lesson names. Written twice so it can loop without a gap.
const strip = () => lessons.filter((_, i) => i % 3 === 0).map((l) => h('span', null, l.headline));
document.getElementById('ticker').append(...strip(), ...strip());

// One card per module, each with its own cover picture in public/brand/art/ (module-1.webp, ...).
const modules = [...new Set(lessons.map((l) => l.module))];
const TINTS = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#d97706', '#16803c'];
const cards = modules.map((m, i) => {
  const list = lessons.filter((l) => l.module === m);
  const img = Object.assign(h('img'), { src: `/brand/art/module-${i + 1}.webp`, alt: '', loading: 'lazy' });
  const range = list.length > 1 ? `Lessons ${list[0].number}–${list.at(-1).number}` : `Lesson ${list[0].number}`;
  const card = h(
    'a',
    'mod',
    h('span', 'info', h('small', null, range), h('b', null, m), h('ul', null, ...list.slice(0, 3).map((l) => h('li', null, l.headline))), h('span', 'go', 'Explore →')),
    h('span', 'tile', img),
  );
  card.href = `/learn.html#/${list[0].id}`;
  card.style.setProperty('--m', TINTS[i % TINTS.length]);
  return card;
});
document.getElementById('modules').append(...cards);

// Buttons above the cards: show all modules, or one.
const names = [`All (${lessons.length})`, ...modules];
const filters = names.map((name, i) => {
  const b = h('button', null, name);
  b.onclick = () => show(i);
  return b;
});
function show(n) {
  filters.forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
  cards.forEach((c, i) => (c.hidden = n > 0 && i !== n - 1));
}
document.getElementById('filters').append(...filters);
show(0);

// Someone already signed in wants their lessons, not the sign-in page.
if (localStorage.getItem(SETUP_KEY)) {
  const link = document.querySelector('.who a');
  link.textContent = 'My course';
  link.href = '/learn.html';
}
