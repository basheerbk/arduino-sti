// The sign-in, account setup and privacy pages.
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
import { priceTag } from './offer.js';
import { BRAND } from './brand.js';

const a = (className, href, text) => Object.assign(h('a', className, text), { href });

/** Where to go once signed in and set up: the lesson that asked, or the course page. */
export const next = {
  remember: (hash) => sessionStorage.setItem('after-login', hash),
  wantsSimulator: () => sessionStorage.getItem('after-login')?.startsWith('/') ?? false,
  take() {
    const hash = sessionStorage.getItem('after-login') || '#/';
    sessionStorage.removeItem('after-login');
    return hash;
  },
};

/** Carries on to where the visitor was heading: a lesson here, or the simulator page. */
export function goOn() {
  const to = next.take();
  if (to.startsWith('/') && !to.startsWith('//')) location.assign(to);
  else location.hash = to;
}

/** One way in for new and returning people. Anyone new is asked to set up straight afterwards. */
export function authPage(app, lesson) {
  const go = h('button', 'btn google', h('i', null, 'G'), 'Continue with Google');
  go.onclick = () => {
    if (lesson) next.remember(`#/${lesson.id}`);
    cloud.signIn();
  };
  // Google sends a refused or cancelled sign-in back with the reason in the address.
  const problem = new URLSearchParams(location.search).get('error_description');
  app.className = '';
  app.replaceChildren(
    h(
      'section',
      'auth',
      h(
        'div',
        'auth-art',
        h('h2', null, 'Your first light is ', h('em', null, 'one click away.')),
        h('p', null, 'Sign in to build it, code it and watch it glow.'),
        h('ul', null, h('li', null, '31 lessons, from a blink to your own project'), h('li', null, 'A circuit simulator, no parts needed'), h('li', null, 'A printable handout for every lesson')),
        Object.assign(h('img'), { src: '/brand/art/spark.webp', alt: 'A hand connecting a wire on a breadboard as a small LED lights up' }),
      ),
      h(
        'div',
        'auth-form',
        h('h1', null, 'Sign in to continue'),
        h('p', 'lead', lesson ? `Lesson ${lesson.number} is waiting: ${lesson.headline}.` : next.wantsSimulator() ? 'Your workbench is ready. Sign in to open the simulator.' : 'New or returning, use the same button.'),
        problem ? h('p', 'problem', `Sign-in did not finish: ${problem}`) : null,
        go,
        h('p', 'muted', 'First time? You will set up your account next.'),
        a('back', '/home.html', '‹ Back to home'),
      ),
    ),
  );
}

/** Account setup after the first sign-in, and the place to change the name later. */
export function welcomePage(app, done) {
  const { childName, ready } = cloud.account;
  // The first time, the first name from Google is filled in ("joseph thomas" gives "Joseph").
  const meta = cloud.account.user.user_metadata ?? {};
  const google = (meta.given_name || meta.full_name || meta.name || '').trim().split(/\s+/)[0] ?? '';
  const suggested = google && google.charAt(0).toUpperCase() + google.slice(1);
  const name = Object.assign(h('input', 'field'), { name: 'learner', maxLength: 40, required: true, autocomplete: 'given-name', value: childName || suggested });
  const error = h('p', 'problem');
  const save = h('button', 'btn accent', ready ? 'Save' : 'Start learning');
  const form = h(
    'form',
    'panel setup',
    h('h1', null, ready ? 'Your name' : 'Set up your account'),
    h('p', 'muted', cloud.account.user.email ?? ''),
    h('label', 'heading', 'First name', name),
    h('p', 'muted', 'A teacher sees it next to the lessons you finish.'),
    save,
    error,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!name.value.trim()) return name.focus();
    save.disabled = true;
    try {
      await cloud.saveSetup({ name: name.value.trim() });
      done();
      goOn();
    } catch (err) {
      save.disabled = false;
      error.textContent = `Could not save: ${err.message}`;
    }
  };
  app.className = '';
  app.replaceChildren(form);
}

const rupee = (n) => `₹${n.toLocaleString('en-IN')}`;

/** Enrolling in the course: from Enroll now, or from a lesson that has not been bought. */
export function payPage(app, lesson, bought) {
  const { test } = cloud.payments;
  const rupees = cloud.price();
  const before = cloud.was();
  const button = h('button', 'btn accent', `Enroll for ${rupee(rupees)}`);
  const error = h('p', 'problem');
  button.onclick = async () => {
    button.disabled = true;
    error.textContent = '';
    try {
      if (await cloud.buy(BRAND.name)) return bought();
    } catch (e) {
      error.textContent = e.message;
    }
    button.disabled = false;
  };
  app.className = '';
  app.replaceChildren(
    h(
      'section',
      'panel setup',
      h('h1', null, 'Enroll in the full course'),
      lesson ? h('p', 'lead', `Lesson ${lesson.number}, ${lesson.headline}, is part of the full course.`) : h('p', 'lead', 'Arduino and IoT Foundations: all 31 lessons, 14 projects, handouts and quizzes.'),
      priceTag({ rupees, was: before, note: cloud.priceNote() }),
      h('p', null, 'Pay once and keep it. Lesson 1 and the simulator stay free.'),
      test ? h('p', 'problem', 'Test mode: no real money is taken.') : null,
      button,
      error,
      a('back', '#/', '‹ Back to the course'),
    ),
  );
}

export function privacyPage(app) {
  const part = (title, text) => [h('h2', null, title), h('p', null, text)];
  app.className = '';
  app.replaceChildren(
    h(
      'article',
      'panel privacy',
      h('h1', null, 'Privacy notice'),
      ...part('What we keep', `When you sign in with Google, ${BRAND.name} receives your name, email address and picture link. We also keep the first name you give and which lessons were finished, video position and quiz score. If you send feedback, we keep the message.`),
      ...part('Who can see it', 'You see your own records. The course teacher sees each learner’s first name and lessons. We do not sell or share this information, and there are no adverts.'),
      ...part('Where it is kept', 'With Supabase, our database provider, on servers in Mumbai, India.'),
      ...part('Payments', 'Razorpay takes payments. We keep the order and payment numbers, the amount and the date. We never see your card or UPI details.'),
      ...part('Removing it', 'Open your profile and choose Delete account. Your name, progress and feedback are removed straight away.'),
      a('back', '#/', '‹ Back to the course'),
    ),
  );
}
