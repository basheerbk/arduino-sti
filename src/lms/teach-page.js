// The teachers' page: /teach, and the front page of teach.makershop.in (see vercel.json).
// First the login, with Google or with an email and password given out in Supabase; then the lessons and class progress.
// gate.js sends anyone who opens the teaching window without logging in back here.
import { PROGRESS_KEY, TEACHER_KEY, LAST_TAUGHT_KEY } from './config.js';
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
import { classProgress } from './class-progress.js';
import { lessons, modules, ABOUT, TINTS } from './site.js';
import { BRAND } from './brand.js';
import { VIDEOS } from './videos.js';

// An internal tool: it opens only at teach.makershop.in (and on this computer while building).
if (!/^(teach\.makershop\.in|localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) location.replace(`https://teach.makershop.in/teach/${location.hash}`);

const $ = (id) => document.getElementById(id);
for (const e of document.querySelectorAll('[data-name]')) e.textContent = BRAND.name;
// Back from Google, the sign-in code (or why it failed) is in the address: Supabase reads it in start(),
// so the address is tidied only after that.
const back = new URLSearchParams(location.search);
const failed = back.get('error_description');
const tidy = () => location.hostname === 'teach.makershop.in' && history.replaceState(null, '', `/${location.hash}`);
if (!back.has('code')) tidy();

// ---------------------------------------------------------------- Login

const form = document.querySelector('.login-card');
const { email, password } = form.elements;
const send = form.querySelector('button.accent');
const problem = form.querySelector('.problem');
$('show').onchange = (e) => (password.type = e.target.checked ? 'text' : 'password');

const WHY = {
  invalid_credentials: 'The email or password is wrong.',
  email_not_confirmed: 'This account is not confirmed yet. Confirm it in Supabase.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
};

// Any Google account can sign in, but only one on the teacher list gets the lessons (see the end of this file).
$('google').onclick = () =>
  cloud.teacherGoogle().then(({ error }) => error && (problem.textContent = 'Could not open Google sign-in. Try again.'));

form.onsubmit = async (e) => {
  e.preventDefault();
  send.disabled = true;
  send.textContent = 'Logging in…';
  problem.textContent = '';
  try {
    if (await cloud.teacherSignIn(email.value.trim(), password.value)) {
      localStorage.setItem(TEACHER_KEY, '1');
      return location.reload();
    }
    problem.textContent = 'This account is not a teacher account.';
  } catch (err) {
    problem.textContent = WHY[err.code] ?? 'Could not log in. Check your internet connection and try again.';
  }
  send.disabled = false;
  send.textContent = 'Log in';
};

// ---------------------------------------------------------------- Lessons and class progress

function showDesk() {
  const last = lessons.find((l) => l.id === localStorage.getItem(LAST_TAUGHT_KEY));
  if (last) {
    $('go').href = `/?class=${last.id}&teach`;
    $('go').textContent = `Continue Lesson ${last.number} →`;
  }
  const filmed = lessons.filter((l) => VIDEOS[l.id]).length;
  $('count').textContent = `${filmed} of ${lessons.length} lessons ${filmed === 1 ? 'has' : 'have'} a video.`;
  $('logout').onclick = () => cloud.signOut(PROGRESS_KEY);

  const link = (href, text) => Object.assign(h('a', null, text), { href });
  $('units').append(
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
  $('desk').hidden = false;
  // The page was empty until now, so a link to a part of it has to be followed again.
  if (location.hash.length > 1) $(location.hash.slice(1))?.scrollIntoView();

  cloud.everyone().then(
    (people) => $('people').replaceChildren(classProgress(people, lessons)),
    (err) => $('people').replaceChildren(h('p', 'lead mid', `Could not load: ${err.message}`)),
  );
}

cloud.start(() => {}).then(
  async () => {
    tidy();
    if (cloud.account.teacher) return showDesk();
    $('login').hidden = false;
    if (cloud.account.user) {
      problem.textContent = `${cloud.account.user.email} is not a teacher account.`;
      await cloud.leave();
    } else if (failed) problem.textContent = `Google sign-in did not finish: ${failed}`;
    email.focus();
  },
  () => {
    $('login').hidden = false;
    problem.textContent = 'Could not connect. Check your internet connection, then open this page again.';
    send.disabled = true;
  },
);
