// The teacher's own link. /teach goes straight to the teaching window (slides, circuit, code and
// recording) with the lesson taught last; /teach/?lessons is the list to pick another one from.
// Open to anyone who has the address, for now; class progress still needs a teacher's account.
import { SETUP_KEY, TEACHER_KEY, LAST_TAUGHT_KEY } from './config.js';
import { h } from '../ui/dialogs.js';
import { lessons, modules, ABOUT, TINTS, setUpHeader } from './site.js';
import { VIDEOS } from './videos.js';

if (!new URLSearchParams(location.search).has('lessons')) {
  const last = localStorage.getItem(LAST_TAUGHT_KEY);
  location.replace(`/?class=${lessons.some((l) => l.id === last) ? last : 'c01'}&teach`);
} else {
  setUpHeader('Teacher');
  // teach.makershop.in (see vercel.json) sends these links to the main address, where the teacher signs in.
  const learner = !localStorage.getItem(SETUP_KEY) || localStorage.getItem(TEACHER_KEY) === '0';
  if (learner && !location.hostname.startsWith('teach.')) for (const a of document.querySelectorAll('[href$="#/teacher"]')) a.remove();
  const link = (href, text) => Object.assign(h('a', null, text), { href });
  document.getElementById('units').append(
    ...modules.map((m, i) => {
      const unit = h(
        'section',
        'unit',
        h('header', null, h('div', null, h('small', null, m), h('h3', null, ABOUT[m][0]))),
        ...lessons
          .filter((l) => l.module === m)
          .map((l) => {
            const open = link(`/?class=${l.id}&teach`, 'Teach →');
            open.className = 'btn';
            open.setAttribute('aria-label', `Teach lesson ${l.number}: ${l.headline}`);
            return h(
              'div',
              'teach-row',
              h('i', null, String(l.number)),
              h('span', null, h('b', null, l.headline), VIDEOS[l.id] ? 'Video added' : 'No video yet', ' · ', link(`/learn.html#/${l.id}`, 'See it as a learner')),
              open,
            );
          }),
      );
      unit.style.setProperty('--m', TINTS[i % TINTS.length]);
      return unit;
    }),
  );
  document.body.hidden = false;
}
