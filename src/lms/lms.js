// The course site: a list of lessons, and a page for each with its video, notes, simulator link,
// handout and quiz. Progress is kept in this browser only; there are no accounts.
import { MODULE_1 } from '../course/module-1.js';
import { MORE } from '../course/more-lessons.js';
import { h } from '../ui/dialogs.js';
import { VIDEOS, QUIZZES } from './videos.js';
import { BRAND } from './brand.js';
import * as cloud from './account.js';
import { classProgress } from './class-progress.js';
import { PROGRESS_KEY, LOW_DATA_KEY, FREE_LESSON, ORG_KEY } from './config.js';
import { profilePage } from './profile-page.js';
import { accountMenu, remember, me, simulatorOnly } from './top-bar.js';
import { teachSite, teachUrl } from './teach-site.js';
import { authPage, welcomePage, privacyPage, cartPage, paidPopup, goOn, next } from './auth-pages.js';
import { orgPage, notCoveredPage } from './org.js';
import { longDay } from './about.js';
import { icon } from '../ui/icons.js';
import { notes } from './notes.js';

const LESSONS = Object.entries({ ...MORE, ...MODULE_1 })
  .map(([id, l]) => ({ id, module: 'Module 1', ...l }))
  .sort((a, b) => a.number - b.number);

let progress = {};
try {
  progress = JSON.parse(localStorage.getItem(PROGRESS_KEY)) ?? {};
} catch {
  // A damaged or blocked store: start fresh.
}
const save = () => {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    cloud.push(progress);
    noteCourse();
  } catch {
    // Private windows can refuse; the page still works.
  }
};
const of = (id) => (progress[id] ??= {});

const app = document.getElementById('app');
const glyph = (name, size = 18) => rich('span', icon(name, size));
document.querySelector('.brand b').textContent = BRAND.name;
document.querySelector('.brand small').textContent = BRAND.line;
/** Each module has its own colour, used on its cover, ring and lesson numbers. */
const COLOURS = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ea8a0c', '#16803c'];
const colour = (m) => COLOURS[MODULES.indexOf(m) % COLOURS.length];
const tint = (el, m) => {
  el.style.setProperty('--m', colour(m));
  return el;
};
const ring = (list) => {
  const share = Math.round((doneCount(list) / list.length) * 100);
  const r = h('span', 'ring', h('i', null, `${share}%`));
  r.style.setProperty('--p', `${share}%`);
  return r;
};
const pad = (n) => String(n).padStart(2, '0');
const clock = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
/** Lesson text holds a little markup such as <b>; it is ours, never typed by a visitor. */
const rich = (tag, html) => Object.assign(document.createElement(tag), { innerHTML: html });
const link = (cls, href, ...kids) => Object.assign(h('a', cls, ...kids), { href });

const picture = (l) => Object.assign(h('img'), { src: `/course/${l.id}/circuit.png`, alt: '', loading: 'lazy' });
const MODULES = [...new Set(LESSONS.map((l) => l.module))];
const inModule = (m) => LESSONS.filter((l) => l.module === m);
const doneCount = (list) => list.filter((l) => progress[l.id]?.done).length;
const meter = (list) => {
  const bar = h('span', 'bar', h('i'));
  bar.firstChild.style.width = `${(doneCount(list) / list.length) * 100}%`;
  return bar;
};

/** Where "Continue" goes: the lesson left open, or the next one after it that isn't done. */
function nextLesson() {
  const from = Math.max(0, LESSONS.findIndex((l) => l.id === progress.last));
  return [...LESSONS.slice(from), ...LESSONS.slice(0, from)].find((l) => !progress[l.id]?.done) ?? LESSONS[0];
}

let openModule = null; // the module shown open on the course page

function home() {
  const done = doneCount(LESSONS);
  const next = nextLesson();
  openModule ??= next.module;
  const card = (l) =>
    link(
      `card ${progress[l.id]?.done ? 'done' : ''}`,
      `#/${l.id}`,
      h('span', 'thumb', picture(l), VIDEOS[l.id] ? h('span', 'tag', '▶ Video') : null),
      h('span', 'num', progress[l.id]?.done ? '✓' : String(l.number)),
      h('b', null, l.headline),
      h('span', 'muted', l.lead),
    );
  const groups = MODULES.map((m) => {
    const list = inModule(m);
    const box = h(
      'details',
      'module',
      h('summary', null, h('span', 'badge', glyph('chip', 22)), h('span', 'title', h('h2', null, m), h('span', 'muted', `${list.length} lesson${list.length > 1 ? 's' : ''} · ${doneCount(list)} done`)), ring(list)),
      h('div', 'grid', ...list.map(card)),
    );
    tint(box, m);
    box.open = m === openModule;
    // One module open at a time.
    box.addEventListener('toggle', () => {
      if (!box.open) return;
      openModule = m;
      for (const other of app.querySelectorAll('details.module')) if (other !== box) other.open = false;
    });
    return box;
  });
  app.className = '';
  const videos = Object.keys(VIDEOS).length;
  const fact = (value, label) => h('span', 'fact', h('b', null, String(value)), label);
  const go = link('btn accent', `#/${next.id}`, glyph('play', 16), `${done || progress.last ? 'Continue' : 'Start'}: Lesson ${next.number} · ${next.headline}`);
  app.replaceChildren(
    h(
      'section',
      'hero',
      h(
        'div',
        null,
        h('p', 'eyebrow', 'Arduino and IoT foundations', cloud.account.paid || cloud.account.org?.course ? h('span', 'enrolled', '✓ Enrolled') : null),
        h('h1', null, 'Build it. Code it. ', h('em', null, 'See it work.')),
        h('p', 'sub', 'Watch a short lesson, build the circuit in your browser, then check what you learned.'),
        go,
        // Not bought yet: Lesson 1 is open, and the way to the rest.
        cloud.account.org
          ? h('p', 'enroll-line', `From ${cloud.account.org.name}, until ${longDay(cloud.account.org.ends_on)}: all lessons and `, link(null, '/?practice', 'the full simulator ›'))
          : !cloud.lessonsOpen()
          ? h('p', 'enroll-line', 'Lesson 1 is free. ', link(null, '#/enroll', `Enroll for ₹${cloud.price().toLocaleString('en-IN')} to open all ${LESSONS.length} lessons and the full simulator ›`))
          : null,
        h('div', 'facts', fact(LESSONS.length, 'lessons'), fact(MODULES.length, 'modules'), fact(videos, videos === 1 ? 'video' : 'videos'), fact(`${done}/${LESSONS.length}`, 'done')),
      ),
      h('div', 'showcase', picture(next), h('span', null, `Up next · Lesson ${next.number}`)),
    ),
    h('h2', 'section-title', 'Your path'),
    ...groups,
  );
}

function player(lesson) {
  const info = VIDEOS[lesson.id];
  if (!info) return h('figure', 'no-video', picture(lesson), h('figcaption', null, 'The circuit you will build. The video is coming soon.'));
  const video = Object.assign(h('video'), { src: info.src, controls: true, preload: localStorage.getItem(LOW_DATA_KEY) ? 'none' : 'metadata', playsInline: true });
  // A branded cover over the video until it first plays.
  const cover = h('button', 'poster', h('span', 'words', h('small', null, `Lesson ${lesson.number} · Video`), h('b', null, lesson.headline)), picture(lesson), h('span', 'play', glyph('play', 30)));
  cover.setAttribute('aria-label', `Play the video: ${lesson.headline}`);
  cover.onclick = () => video.play().catch(() => {});
  video.addEventListener('play', () => cover.remove());
  const state = of(lesson.id);
  let saved = 0;
  video.addEventListener('loadedmetadata', () => {
    if (state.at > 5 && state.at < video.duration - 15) video.currentTime = state.at;
  });
  const chips = info.chapters.map(([at, name]) => {
    const b = h('button', 'chip', h('span', null, clock(at)), ` ${name}`);
    b.onclick = () => {
      video.currentTime = at;
      video.play().catch(() => {});
    };
    return b;
  });
  video.addEventListener('timeupdate', () => {
    const now = info.chapters.reduce((k, [at], i) => (video.currentTime >= at - 0.5 ? i : k), 0);
    chips.forEach((c, i) => c.classList.toggle('now', i === now));
    if (Math.abs(video.currentTime - saved) > 4) {
      saved = state.at = video.currentTime;
      state.ts = Date.now();
      save();
    }
  });
  const box = h('div', 'video', h('div', 'stage', video, cover), h('div', 'chips', ...chips));
  video.addEventListener('error', () => box.replaceChildren(h('div', 'no-video', h('b', null, 'This video is not on the website yet.'), h('span', null, 'You can still build it in the simulator and read the handout.'))));
  return box;
}

function quiz(lesson) {
  const marked = QUIZZES[lesson.id];
  if (!marked) return h('section', 'panel', h('h2', null, 'Check yourself'), h('ol', null, ...lesson.quiz.map((q) => h('li', null, q))), h('p', 'muted', 'Answer in your notebook.'));
  const state = of(lesson.id);
  const result = h('p', 'result');
  const groups = marked.map(([question, choices], q) =>
    h('fieldset', null, h('legend', null, `${q + 1}. ${question}`), ...choices.map((text, c) => {
      const input = Object.assign(h('input'), { type: 'radio', name: `q${q}`, value: c });
      return h('label', null, input, ` ${text}`);
    })),
  );
  const check = h('button', 'btn', 'Check answers');
  check.onclick = () => {
    let right = 0;
    let answered = 0;
    groups.forEach((g, q) => {
      const picked = g.querySelector('input:checked');
      if (!picked) return;
      answered++;
      const ok = Number(picked.value) === marked[q][2];
      right += ok;
      g.className = ok ? 'right' : 'wrong';
    });
    if (answered < marked.length) return (result.textContent = 'Answer every question first.');
    state.score = Math.max(state.score ?? 0, right);
    state.ts = Date.now();
    save();
    result.textContent = right === marked.length ? `All ${right} correct. Well done!` : `${right} of ${marked.length} correct. Try the red ones again.`;
  };
  if (state.score != null) result.textContent = `Your best score: ${state.score} of ${marked.length}`;
  return h('section', 'panel', h('h2', null, 'Quiz'), ...groups, check, result);
}

/** The list beside the lesson on wide screens: this module's lessons, and the other modules. */
function sidebar(lesson) {
  const list = inModule(lesson.module);
  return tint(h(
    'aside',
    'side',
    link('back', '#/', '‹ All lessons'),
    h('h3', null, lesson.module),
    h('span', 'muted', `${doneCount(list)} of ${list.length} done`),
    meter(list),
    h('nav', null, ...list.map((l) =>
      link(
        `row ${l === lesson ? 'here' : ''} ${progress[l.id]?.done ? 'done' : ''}`,
        `#/${l.id}`,
        h('span', 'num', progress[l.id]?.done ? '✓' : String(l.number)),
        h('span', null, l.headline),
      ),
    )),
    // The module may end here; the next lesson is then in the next module.
    nextOf(lesson) && nextOf(lesson).module !== lesson.module
      ? link('up-next', `#/${nextOf(lesson).id}`, h('small', null, `Up next · ${nextOf(lesson).module}`), h('b', null, `Lesson ${nextOf(lesson).number} · ${nextOf(lesson).headline} ›`))
      : null,
  ), lesson.module);
}

const nextOf = (lesson) => LESSONS[LESSONS.indexOf(lesson) + 1] ?? null;

/** Notes, Quiz and Challenge share one space. */
function tabs(pages) {
  const buttons = pages.map(([name], i) => {
    const b = h('button', 'tab', name);
    b.setAttribute('role', 'tab');
    b.onclick = () => show(i);
    return b;
  });
  const bodies = pages.map(([, body]) => h('div', 'tabpage', body));
  function show(n) {
    buttons.forEach((b, i) => b.setAttribute('aria-selected', String(i === n)));
    bodies.forEach((b, i) => (b.hidden = i !== n));
  }
  const bar = h('div', 'tabs', ...buttons);
  bar.setAttribute('role', 'tablist');
  show(0);
  return h('div', null, bar, ...bodies);
}

function lessonPage(lesson) {
  progress.last = lesson.id;
  save();
  const state = of(lesson.id);
  const i = LESSONS.indexOf(lesson);
  const mark = h('button', 'btn');
  const before = i > 0 ? LESSONS[i - 1] : null;
  const after = nextOf(lesson);
  // Beside Done: the way on, bright once this lesson is done.
  const onward = after ? link('btn ghost next', `#/${after.id}`, 'Next lesson ›') : link('btn ghost next', '#/', 'All lessons ›');
  const paint = () => {
    mark.replaceChildren(glyph('check'), state.done ? 'Done' : 'Mark as done');
    mark.classList.toggle('ok', !!state.done);
    onward.classList.toggle('accent', !!state.done);
    onward.classList.toggle('ghost', !state.done);
  };
  mark.onclick = () => {
    state.done = !state.done;
    state.ts = Date.now();
    save();
    paint();
    app.querySelector('.side').replaceWith(sidebar(lesson));
  };
  paint();
  const pdf = `/handouts/lesson-${pad(lesson.number)}.pdf`;
  const challenge = h('div', 'levels', ...['Easy', 'Medium', 'Hard'].map((name, k) => h('section', `panel ${name.toLowerCase()}`, h('h2', null, name), h('p', null, lesson.challenge[k]))));
  app.className = 'lesson';
  tint(app, lesson.module);
  app.replaceChildren(
    sidebar(lesson),
    h(
      'article',
      null,
      link('back only-narrow', '#/', '‹ All lessons'),
      h('p', 'eyebrow', `${lesson.module} · Lesson ${lesson.number}`),
      h('h1', null, lesson.headline),
      h('p', 'lead', lesson.lead),
      player(lesson),
      h('div', 'actions', link('btn', `/?class=${lesson.id}`, glyph('chip'), 'Build it in the simulator'), mark, onward),
      tabs([
        ['Notes', notes(lesson, pdf)],
        ['Quiz', quiz(lesson)],
        ['Challenge', challenge],
      ]),
      h(
        'nav',
        'pager',
        before ? link('page-link', `#/${before.id}`, h('small', null, '‹ Previous'), h('b', null, `Lesson ${before.number} · ${before.headline}`)) : h('span'),
        after
          ? link('page-link next', `#/${after.id}`, h('small', null, 'Next ›'), h('b', null, `Lesson ${after.number} · ${after.headline}`))
          : link('page-link next', '#/', h('small', null, 'You reached the last lesson'), h('b', null, 'Back to all lessons ›')),
      ),
    ),
  );
}

/** Every lesson asks for sign-in once accounts are switched on.
    This is a friendly gate, not protection: the lesson files are still public. */
const locked = () => cloud.enabled && !(cloud.account.user && cloud.account.ready);
/** With payments on, everything but the free lesson has to be bought (teachers excepted). */
const unbought = (lesson) => lesson.id !== FREE_LESSON && !cloud.lessonsOpen();
/** Enrolled: bought, from an organisation, or (for a free course) started. Teachers have their own access. */
const enrolled = () => cloud.account.paid || Boolean(cloud.account.org?.course) || (cloud.price() === 0 && (doneCount(LESSONS) > 0 || Boolean(progress.last)));

/** What the public pages show on this course's card (top-bar.js keeps it with who is signed in). */
function noteCourse() {
  const who = me();
  if (!who || !cloud.account.user) return;
  const up = nextLesson();
  who.courses = { ...who.courses, [cloud.COURSE]: { enrolled: enrolled(), done: doneCount(LESSONS), total: LESSONS.length, next: { id: up.id, number: up.number } } };
  remember(who);
}

/** Someone opened the simulator, or a part of it that is not in the free lesson: gate.js and main.js send
    them here, with the address they wanted after '#/simulator?'. Those who may use it go straight in. */
function simulatorPage() {
  app.className = '';
  if (!checked) return app.replaceChildren(h('p', 'lead', 'Loading…'));
  let address = '/?practice';
  try {
    const wanted = decodeURIComponent(location.hash.slice('#/simulator?'.length));
    if (wanted.startsWith('/?')) address = wanted; // nothing but the simulator opens from here
  } catch {
    // A damaged address opens the plain simulator.
  }
  const { user, ready } = cloud.account;
  if (user && !ready) {
    next.remember(location.hash);
    return void (location.hash = '#/welcome');
  }
  const open = cloud.simulator();
  if (!cloud.enabled || open === null) {
    return tryAgain('Could not open the simulator');
  }
  const id = new URLSearchParams(address.split('#')[0].slice(2)).get('class');
  const lesson = LESSONS.find((l) => l.id === id);
  if (simulatorOnly() && /^c\d\d$/.test(id)) return notCoveredPage(app, lesson); // same rule as gate.js
  if (open && user) return location.replace(address); // so Back does not lead here and straight in again
  if (open) {
    next.remember(location.hash);
    return authPage(app);
  }
  cartPage(app, { simulator: address, lesson: id !== FREE_LESSON && lesson }, (receipt) => {
    noteCourse();
    history.replaceState(null, '', '#/'); // Back does not return to a paid cart
    route();
    paidPopup(receipt, ['Open the simulator →', address], true);
  });
}
/** When the account could not be checked. */
function tryAgain(title) {
  const again = h('button', 'btn accent', 'Try again');
  again.onclick = () => location.reload();
  app.className = '';
  app.replaceChildren(h('h1', null, title), h('p', 'lead', 'We could not check your account just now. Check your internet connection, then try again.'), again);
}
const startAt = (l) => [`Start Lesson ${l.number} →`, `#/${l.id}`];

async function teacherPage() {
  app.className = '';
  app.replaceChildren(h('h1', null, 'Class progress'), h('p', 'muted', 'Loading…'));
  try {
    const people = await cloud.everyone();
    app.replaceChildren(
      link('back', '#/', '‹ All lessons'),
      h('h1', null, 'Class progress'),
      classProgress(people, LESSONS),
    );
  } catch (e) {
    app.replaceChildren(h('h1', null, 'Class progress'), h('p', 'lead', `Could not load: ${e.message}`));
  }
}

/** The header: Sign in, or the account menu. The blog is linked from the footer only. */
function accountBar() {
  const box = document.getElementById('account');
  if (!cloud.enabled) return;
  const { user, childName, ready, teacher, org } = cloud.account;
  if (!user) return box.replaceChildren(link('btn accent', '#/signin', 'Sign in'));
  const meta = user.user_metadata ?? {};
  const who = { name: childName, googleName: meta.full_name ?? meta.name ?? '', email: org?.login ?? user.email ?? '', picture: meta.avatar_url ?? meta.picture ?? '', ready, teacher, total: LESSONS.length };
  remember({ ...who, courses: me()?.courses });
  noteCourse();
  // On phones the bar has no room for the page links, so the menu carries them.
  const simulator = [['Simulator', '/?practice']];
  box.replaceChildren(accountMenu(who, { logOut: () => cloud.signOut(PROGRESS_KEY, '/'), [simulatorOnly() ? 'first' : 'extra']: simulator }));
}
/** Marks Lessons as the page you are on, on the lesson list and every lesson. */
function markPage(lessonsHere) {
  const a = document.querySelector('.top [data-page="lessons"]');
  if (a) a.hidden = simulatorOnly();
  if (lessonsHere) a?.setAttribute('aria-current', 'page');
  else a?.removeAttribute('aria-current');
}
/** True once sign-in has been checked with Supabase (or found switched off). */
let checked = false;
/** True if that check broke off, so nothing is known about the person signed in here. */
let failed = false;

function route() {
  const lesson = LESSONS.find((l) => `#/${l.id}` === location.hash);
  document.title = lesson ? `${lesson.headline} · ${BRAND.name}` : `${BRAND.name} · ${BRAND.line}`;
  const at = location.hash;
  const { user } = cloud.account;
  markPage(at === '' || at === '#/' || Boolean(lesson));
  if (at === '#/logout') {
    // From the account menu on pages without Supabase. Waits until sign-in has been checked.
    app.className = '';
    app.replaceChildren(h('p', 'lead', 'Signing out…'));
    if (!checked) return; // route() runs again once sign-in has been checked
    if (!user) {
      localStorage.removeItem(ORG_KEY);
      return location.replace('/');
    }
    cloud.signOut(PROGRESS_KEY, '/').then((done) => done || location.replace('#/'));
    return;
  }
  if (failed && at !== '#/privacy' && (simulatorOnly() || lesson || /^#\/(signin|login|signup|org|welcome|profile|simulator|enroll|teacher)/.test(at))) tryAgain('Could not check your account');
  // A login ID that was signed out here, or stopped working: back to its own sign-in page, not Google's or the cart.
  else if (checked && cloud.enabled && !user && cloud.orgHere() && (lesson || /^#\/(signin|login|signup|simulator|welcome|profile)/.test(at))) {
    if (lesson || at.startsWith('#/simulator')) next.remember(at);
    orgPage(app);
  }
  else if (at === '#/org') {
    if (!checked) app.replaceChildren(h('p', 'lead', 'Loading…'));
    else if (!cloud.enabled) tryAgain('Could not open the sign-in page');
    else orgPage(app);
  }
  else if (/^#\/(signin|login|signup)$/.test(at) && cloud.enabled && !user) authPage(app);
  else if (at === '#/welcome' && user) welcomePage(app, accountBar);
  else if (at === '#/profile' && user) profilePage(app, { done: doneCount(LESSONS), total: LESSONS.length, up: nextLesson(), progressKey: PROGRESS_KEY });
  else if (at === '#/privacy') privacyPage(app);
  else if (at === '#/teacher' && !teachSite) location.replace(teachUrl('/teach/#progress'));
  else if (at === '#/teacher' && cloud.account.teacher) teacherPage();
  else if (/^#\/simulator(\?|$)/.test(at)) simulatorPage();
  // An organisation that gave the simulator only: no lesson pages. A link to a lesson says so.
  else if (simulatorOnly()) {
    if (!checked) app.replaceChildren(h('p', 'lead', 'Loading…'));
    else if (lesson || at === '#/enroll') notCoveredPage(app, lesson);
    else location.replace('/?practice');
  }
  else if (lesson && unbought(lesson) && checked) cartPage(app, { lesson }, (receipt) => {
    noteCourse();
    route();
    paidPopup(receipt, startAt(lesson));
  });
  else if (lesson && locked()) {
    if (!user) authPage(app, lesson);
    else {
      sessionStorage.setItem('after-login', at);
      welcomePage(app, accountBar);
    }
  }
  else if (at === '#/enroll') {
    // From Enroll now on the home and course pages.
    if (!checked) return app.replaceChildren(h('p', 'lead', 'Loading…'));
    if (!cloud.enabled) location.replace('#/');
    else if (user && !cloud.account.ready) {
      sessionStorage.setItem('after-login', at);
      location.hash = '#/welcome';
    } else if (!cloud.lessonsOpen()) {
      cartPage(app, {}, (receipt) => {
        noteCourse();
        history.replaceState(null, '', '#/'); // Back does not return to a paid cart
        route();
        paidPopup(receipt, startAt(nextLesson()), true);
      });
    } else location.replace('#/'); // already enrolled, a teacher, or free
  }
  else if (lesson) lessonPage(lesson);
  else home();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
cloud
  .start((rows) => {
    checked = true;
    progress = cloud.merge(progress, rows);
    if (cloud.account.user) save();
    accountBar();
    const { user, ready } = cloud.account;
    const waiting = sessionStorage.getItem('after-login');
    // Not set up yet: that comes first. Already set up: carry on to where they were heading.
    if (user && !ready && location.hash !== '#/logout') {
      if (!waiting && /^#\/(c\d\d$|enroll$|simulator)/.test(location.hash)) sessionStorage.setItem('after-login', location.hash);
      location.hash = '#/welcome';
    }
    else if (user && waiting) goOn();
    // A login ID that stopped working: say why.
    else if (cloud.account.closed && /^(#\/)?$/.test(location.hash)) location.hash = '#/org';
    route();
  })
  .catch((e) => {
    console.warn('Sign-in is unavailable:', e.message);
    failed = cloud.enabled;
  })
  .finally(() => {
    // Sign-in switched off or unreachable: nothing to wait for any more.
    if (checked) return;
    checked = true;
    if (simulatorOnly() || /^#\/(logout|enroll|simulator|org|signin|welcome|profile)/.test(location.hash)) route();
  });
