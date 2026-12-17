// The public course page: what you build, and every lesson, filled in from the lessons themselves.
import { h } from '../ui/dialogs.js';
import { lessons, modules, ABOUT, TINTS, setUpHeader } from './site.js';
import { COURSES } from './courses.js';
import { offer } from './offer.js';

setUpHeader();

// The price and Enroll now, or Enrolled and Continue; Start the course until the price is known.
const course = COURSES.find((c) => c.id === 'arduino');
document.getElementById('offer').replaceWith(
  Object.assign(offer({ ...course, start: course.learn, startText: 'Start the course →' }, { second: ['View the syllabus', '#lessons'] }), { id: 'offer' }),
);

// The Malayalam course page (/ml/course.html) is made from this one.
const inMalayalam = document.documentElement.lang === 'ml';
const facts = [['Modules', modules.length], ['Lessons', lessons.length], ['Projects', 14], ['Level', inMalayalam ? 'തുടക്കക്കാർക്ക്' : 'Beginner'], ['Language', inMalayalam ? 'മലയാളം' : 'Malayalam'], ['Format', inMalayalam ? 'സ്വന്തം വേഗത്തിൽ' : 'Self-paced']];
document.getElementById('glance').append(...facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, String(v)))));
document.getElementById('count').textContent = lessons.length;

// Named here for what it is; the lesson's own name is a command ("Guard the door").
const BUILDS = { c07: 'Pedestrian crossing', c13: 'Room monitor', c18: 'Smart dustbin', c21: 'Plant station', c24: 'Smart street light', c31: 'Door alarm' };
document.getElementById('builds').append(
  ...Object.entries(BUILDS).map(([id, name]) => {
    const lesson = lessons.find((l) => l.id === id);
    const img = Object.assign(h('img'), { src: `/course/${id}/circuit.png`, alt: '', loading: 'lazy' });
    return h('div', 'build', img, h('b', null, name), h('span', null, `${lesson.lead.replace(/^A project (that|with)/, (_, w) => (w === 'with' ? 'It has' : 'It'))} Lesson ${lesson.number}.`));
  }),
);

document.getElementById('syllabus').append(
  ...modules.map((m, i) => {
    const list = lessons.filter((l) => l.module === m);
    const unit = h(
      'section',
      'unit',
      h(
        'header',
        null,
        Object.assign(h('img'), { src: `/brand/art/module-${i + 1}.webp`, alt: '', loading: 'lazy' }),
        h('div', null, h('small', null, `${m} · ${list.length} lesson${list.length > 1 ? 's' : ''}`), h('h3', null, ABOUT[m][0]), h('p', 'muted', ABOUT[m][1])),
      ),
      ...list.map((l) => {
        const open = Object.assign(h('a', null, 'Open this lesson'), { href: `/learn.html#/${l.id}` });
        return h(
          'details',
          null,
          h('summary', null, h('i', null, String(l.number)), h('span', null, h('b', null, l.headline), l.lead)),
          h('div', 'inside', h('ul', null, ...l.goals.map((g) => h('li', null, g))), open),
        );
      }),
    );
    unit.id = `module-${i + 1}`;
    unit.style.setProperty('--m', TINTS[i % TINTS.length]);
    return unit;
  }),
);
// The modules were not there when the browser first looked for the address's #module-2.
if (/^#module-\d$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
