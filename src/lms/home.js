// The landing page: the brand and the list of courses (courses.js).
import { h } from '../ui/dialogs.js';
import { BRAND } from './brand.js';
import { COURSES } from './courses.js';
import { setUpHeader } from './site.js';

setUpHeader(BRAND.line);

document.getElementById('courseList').append(
  ...COURSES.map((c) => {
    const open = c.href && Object.assign(h('a', 'btn accent', 'View course →'), { href: c.href });
    return h(
      'article',
      c.href ? 'offer' : 'offer planned',
      c.picture && Object.assign(h('img'), { src: c.picture, alt: '', loading: 'lazy' }),
      h('div', null, c.href ? null : h('small', null, 'Planned'), h('h3', null, c.title), h('p', null, c.text), h('p', 'tags', ...c.facts.map((f) => h('span', null, f))), open),
    );
  }),
);

// The simulator recording: fetched when it comes near, and playing only while it can be seen.
const demo = document.getElementById('demo');
const toggle = document.getElementById('demoToggle');
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches; // the visitor's own choice
const play = () => {
  if (!demo.src) demo.src = demo.dataset.src;
  demo.play().catch(() => {}); // a browser that refuses leaves the still picture and the button
};
toggle.onclick = () => {
  paused = !demo.paused;
  if (paused) demo.pause();
  else play();
};
demo.onplay = demo.onpause = () => {
  toggle.textContent = demo.paused ? '▶' : '❚❚';
  toggle.setAttribute('aria-label', demo.paused ? 'Play the recording' : 'Pause the recording');
};
new IntersectionObserver(([seen]) => {
  if (!seen.isIntersecting) demo.pause();
  else if (!paused) play();
}, { rootMargin: '200px 0px' }).observe(demo);
