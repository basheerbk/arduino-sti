// The landing page: the brand and the list of courses (courses.js).
import { h } from '../ui/dialogs.js';
import { COURSES } from './courses.js';
import { setUpHeader } from './site.js';
import { offer } from './offer.js';
import { SIMULATOR_KEY } from './config.js';
import { simulatorOnly } from './top-bar.js';

// Circuits shared before the simulator had its own address (/#p=...) open there, and /home.html shows as /.
// These ran inline in home.html; the site's Content-Security-Policy allows no inline scripts.
if (location.hash.startsWith('#p=')) location.replace(`/?practice${location.hash}`);
if (location.pathname === '/home.html') history.replaceState(null, '', `/${location.search}${location.hash}`);

/** The Malayalam home page (/ml/) is made from this one; its cards use each course's Malayalam. */
const inMalayalam = document.documentElement.lang === 'ml';
const say = (en, ml) => (inMalayalam && ml ? ml : en);
/** In Malayalam, a course page link goes to its Malayalam page. */
const local = (href) => (inMalayalam && href === '/course.html' ? '/ml/course.html' : href);

setUpHeader();

document.getElementById('courseList').append(
  ...COURSES.map((c) => {
    // Price and Enroll now, or Enrolled and Continue; View course until the price is known.
    const open = c.href && offer({ ...c, href: local(c.href), trial: null }, { second: ['View course', local(c.href)] });
    return h(
      'article',
      c.href ? 'offer' : 'offer planned',
      c.picture && Object.assign(h('img'), { src: c.picture, alt: '', loading: 'lazy' }),
      h('div', null, c.href ? null : h('small', null, say('Coming soon', 'ഉടൻ വരുന്നു')), h('h3', null, c.title), h('p', null, say(c.text, c.ml?.text)), h('p', 'tags', ...c.facts.map((f, i) => h('span', null, say(f, c.ml?.facts[i])))), open),
    );
  }),
);

// The button offers the free lesson; people who have the whole simulator go straight to it.
if (['1', 'practice'].includes(localStorage.getItem(SIMULATOR_KEY))) {
  Object.assign(document.getElementById('openSimulator'), { href: '/?practice', textContent: say('Open the simulator', 'Simulator തുറക്കാം') });
}
if (simulatorOnly()) document.querySelector('.hero2 .small').hidden = true; // "Lesson 1 is free…"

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
