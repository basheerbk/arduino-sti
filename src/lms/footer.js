// The footer on every learner page: home.html, course.html, learn.html and the blog.
// It also puts the account menu in the top bar of the pages that do not load Supabase.
import { h } from '../ui/dialogs.js';
import { BRAND } from './brand.js';
import { COURSES } from './courses.js';
import { SETUP_KEY } from './config.js';
import { publicAccount, simulatorOnly } from './top-bar.js';

publicAccount();
// Lesson 1 buttons, for people whose organisation gave them the simulator without the lessons.
if (simulatorOnly()) {
  for (const b of document.querySelectorAll('a.btn[href="/learn.html#/c01"]')) Object.assign(b, { href: '/?practice', textContent: document.documentElement.lang === 'ml' ? 'Simulator തുറക്കാം' : 'Open the simulator' });
}

const a = (href, ...inside) => Object.assign(h('a', null, ...inside), { href });
const list = (title, ...links) => h('nav', null, h('h2', null, title), h('ul', null, ...links.map(([text, href]) => h('li', null, a(href, text)))));

const brand = a('/', Object.assign(h('img'), { src: '/brand/mark.svg', alt: '', width: 48, height: 48 }), h('b', null, BRAND.name));
brand.className = 'foot-brand';

document.querySelector('.site-foot').append(
  h(
    'div',
    'foot-in',
    h('div', 'foot-about', brand, h('p', null, 'Learn electronics by building. Practical courses in Malayalam for beginners of any age, with a simulator that runs in your browser.')),
    list('Courses', ...COURSES.filter((c) => c.href).map((c) => [c.title, c.href]), ['Full syllabus', '/course.html#lessons'], ['All courses', '/#courses']),
    list('Learn', ...(simulatorOnly() ? [] : [localStorage.getItem(SETUP_KEY) ? ['My course', '/learn.html'] : ['Sign in', '/learn.html#/signin']]), ['Simulator', '/?practice'], ['How it works', '/#how']),
    list('Help', ...(__BLOG__ ? [['Blog in Malayalam', '/blog/']] : []), ['Common questions', '/#questions'], ['Privacy notice', '/learn.html#/privacy']),
  ),
  h('p', 'foot-end', `© ${new Date().getFullYear()} ${BRAND.name}. ${BRAND.line}.`),
);
