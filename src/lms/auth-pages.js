// The sign-in, account setup and privacy pages.
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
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

/** A checkbox or radio button with its wording. */
const choice = (type, name, text, value) => {
  const input = Object.assign(h('input'), { type, name, value: value ?? '' });
  return [input, h('label', 'consent', input, h('span', null, ...[text].flat()))];
};

/** Account setup after the first sign-in, and the place to change the name later. */
export function welcomePage(app, done) {
  const { childName, ageGroup, ready } = cloud.account;
  const name = Object.assign(h('input', 'field'), { name: 'learner', maxLength: 40, required: true, autocomplete: 'off', value: childName });
  const [under, underRow] = choice('radio', 'age', 'Under 18', 'under18');
  const [adult, adultRow] = choice('radio', 'age', '18 or over', 'adult');
  under.required = true;
  const [guardian, guardianRow] = choice('checkbox', 'guardian', 'My parent or guardian agrees.');
  const link = Object.assign(a(null, '#/privacy', 'privacy notice'), { target: '_blank' });
  const [notice, noticeRow] = choice('checkbox', 'notice', ['I have read and accept the ', link, '.']);
  notice.required = true;
  const askGuardian = () => {
    guardianRow.hidden = !under.checked;
    guardian.required = under.checked;
  };
  under.onchange = adult.onchange = askGuardian;
  (ageGroup === 'under18' ? under : adult).checked = Boolean(ageGroup);
  // Already accepted: changing the name should not ask for it all again.
  notice.checked = ready;
  guardian.checked = ready && ageGroup === 'under18';
  askGuardian();

  const error = h('p', 'problem');
  const save = h('button', 'btn accent', ready ? 'Save' : 'Start learning');
  const form = h(
    'form',
    'panel setup',
    h('h1', null, ready ? 'Your account' : 'Set up your account'),
    h('p', 'muted', cloud.account.user.email ?? ''),
    h('label', 'heading', 'First name', name),
    h('p', 'muted', 'A teacher sees it next to the lessons you finish.'),
    h('fieldset', null, h('legend', null, 'Your age'), underRow, adultRow),
    guardianRow,
    noticeRow,
    save,
    error,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!name.value.trim()) return name.focus();
    save.disabled = true;
    try {
      await cloud.saveSetup({ name: name.value.trim(), ageGroup: under.checked ? 'under18' : 'adult', guardianOk: under.checked && guardian.checked });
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

/** Shown for a paid lesson that has not been bought. */
export function payPage(app, lesson, bought) {
  const { rupees, test } = cloud.payments;
  const button = h('button', 'btn accent', `Unlock all lessons for ₹${rupees}`);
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
      h('h1', null, 'Unlock the full course'),
      h('p', 'lead', `Lesson ${lesson.number}, ${lesson.headline}, is part of the full course.`),
      h('p', null, 'Pay once. Lesson 1 and the simulator stay free.'),
      cloud.account.ageGroup === 'under18' ? h('p', 'muted', 'Ask a parent or guardian to make the payment.') : null,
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
      ...part('What we keep', `When you sign in with Google, ${BRAND.name} receives your name, email address and picture link. We also keep the first name you give, your age group, when you accepted this notice, and which lessons were finished, video position and quiz score.`),
      ...part('Who can see it', 'You see your own records. The course teacher sees each learner’s first name and lessons. We do not sell or share this information, and there are no adverts.'),
      ...part('Where it is kept', 'With Supabase, our database provider, on servers in Mumbai, India.'),
      ...part('Payments', 'Razorpay takes payments. We keep the order and payment numbers, the amount and the date. We never see your card or UPI details.'),
      ...part('Under 18', 'Ask a parent or guardian before you sign up.'),
      ...part('Removing it', 'Ask your teacher to delete the account and its records.'),
      a('back', '#/', '‹ Back to the course'),
    ),
  );
}
