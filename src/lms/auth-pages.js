// The sign-in, account setup and privacy pages.
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
import { COURSES } from './courses.js';
import { BRAND } from './brand.js';
import { TYPES, ADULT } from './about.js';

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

/** Account setup after the first sign-in, and the place to change the answers later. */
export function welcomePage(app, done) {
  const { childName, ready, about } = cloud.account;
  // The first time, the first name from Google is filled in ("joseph thomas" gives "Joseph").
  const meta = cloud.account.user.user_metadata ?? {};
  const google = (meta.given_name || meta.full_name || meta.name || '').trim().split(/\s+/)[0] ?? '';
  const suggested = google && google.charAt(0).toUpperCase() + google.slice(1);
  const name = Object.assign(h('input', 'field'), { name: 'learner', maxLength: 40, required: true, autocomplete: 'given-name', value: childName || suggested });
  const type = h('select', 'field', Object.assign(h('option', null, 'Choose one'), { value: '' }), ...TYPES.map(([key, label]) => Object.assign(h('option', null, label), { value: key })));
  Object.assign(type, { name: 'type', required: true, value: about.type ?? '' });
  const age = Object.assign(h('input', 'field age'), { name: 'age', type: 'number', inputMode: 'numeric', min: 5, max: 99, step: 1, required: true, value: about.age ?? '' });
  const place = Object.assign(h('input', 'field'), { name: 'institution', maxLength: 80, autocomplete: 'organization', value: about.institution ?? '' });
  const guardian = Object.assign(h('input'), { type: 'checkbox', name: 'guardian', checked: about.guardian });
  const guardianBox = h('label', 'check guardian', guardian, h('span', null, 'A parent or guardian knows I am learning here and agrees.'));
  const error = h('p', 'problem');
  const save = h('button', 'btn accent', ready ? 'Save' : 'Start learning');
  const notice = Object.assign(h('a', null, 'privacy notice'), { href: '/learn.html#/privacy', target: '_blank', rel: 'noopener' });
  const form = h(
    'form',
    'panel setup',
    h('h1', null, ready ? 'Your details' : 'Set up your account'),
    h('p', 'muted', cloud.account.user.email ?? ''),
    h('label', 'heading', 'First name', name),
    h('p', 'muted', 'A teacher sees it next to the lessons you finish.'),
    h('label', 'heading', 'I am a', type),
    h('label', 'heading', 'Age', age),
    guardianBox,
    h('label', 'heading', 'School, college or workplace ', h('small', 'muted', '(optional)'), place),
    h('p', 'muted', 'Saving means you agree to the ', notice, '.'),
    save,
    error,
  );
  const minor = () => age.value !== '' && Number(age.value) < ADULT;
  const showGuardian = () => (guardianBox.hidden = !minor());
  age.oninput = showGuardian;
  showGuardian();
  form.onsubmit = async (e) => {
    e.preventDefault();
    error.textContent = '';
    if (!name.value.trim()) return name.focus();
    if (minor() && !guardian.checked) return (error.textContent = 'Under 18: please ask a parent or guardian, then tick the box.');
    save.disabled = true;
    try {
      await cloud.saveSetup({ name: name.value.trim(), type: type.value, age: Number(age.value), institution: place.value.trim(), guardian: minor() && guardian.checked });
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

/** Where the buyer is: Cart, Payment, Done. */
function buySteps(at) {
  return h('ol', 'buy-steps', ...['Cart', 'Payment', 'Done'].map((name, i) => {
    const li = h('li', i < at ? 'past' : i === at ? 'now' : '', h('i', null, i < at ? '✓' : String(i + 1)), name);
    if (i === at) li.setAttribute('aria-current', 'step');
    return li;
  }));
}

/** The cart: from Enroll now, or from a lesson that has not been bought. Signing in comes only on paying.
    `bought(receipt)` is called once the server has confirmed the money. */
export function cartPage(app, lesson, bought) {
  const { test } = cloud.payments;
  const course = COURSES.find((c) => c.id === cloud.COURSE);
  const rupees = cloud.price();
  const before = cloud.was();
  const signedIn = Boolean(cloud.account.user);
  const button = h('button', 'btn accent', `Pay ${rupee(rupees)}`);
  const status = h('p', 'pay-status');
  status.setAttribute('role', 'status');
  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle('problem', bad);
  };
  const steps = h('div', null, buySteps(0));
  const at = (i) => steps.replaceChildren(buySteps(i));
  const signInFirst = () => {
    next.remember(lesson ? `#/${lesson.id}` : '#/enroll');
    if (signedIn) location.hash = '#/welcome';
    else authPage(app, lesson);
  };
  const already = h('button', 'link', 'Already enrolled? Sign in');
  already.onclick = signInFirst;
  button.onclick = async () => {
    if (!signedIn || !cloud.account.ready) return signInFirst();
    button.disabled = true;
    at(1);
    say('Opening the payment window…');
    try {
      const receipt = await cloud.buy(BRAND.name, () => say('Confirming your payment. Please keep this page open…'));
      if (receipt) return bought(receipt);
      at(0);
      say('Payment was not completed. Your course is still in the cart.');
    } catch (e) {
      if (e.unconfirmed) {
        say('We could not confirm your payment yet. If money was taken, do not pay again: check your connection and press Check again.', true);
        button.textContent = 'Check again';
      } else {
        at(0);
        say(e.message, true);
      }
    }
    button.disabled = false;
  };
  const row = (cls, name, value) => h('p', cls, h('span', null, name), h('span', null, value));
  const picture = Object.assign(h('img'), { src: course.picture, alt: '' });
  app.className = '';
  app.replaceChildren(
    h(
      'section',
      'cart',
      steps,
      h('h1', null, 'Your cart'),
      lesson ? h('p', 'lead', `Lesson ${lesson.number}, ${lesson.headline}, is part of the full course.`) : null,
      h(
        'div',
        'cart-cols',
        h(
          'div',
          'panel cart-item',
          picture,
          h('div', null, h('h2', null, course.title), h('p', 'muted', course.facts.join(' · ')), h('ul', null, h('li', null, 'All lessons, handouts and quizzes'), h('li', null, 'Pay once and keep it'), h('li', null, 'Learn on any device you sign in on'))),
        ),
        h(
          'div',
          'panel cart-sum',
          h('h2', null, 'Order summary'),
          before > rupees ? row('', 'Price', rupee(before)) : null,
          before > rupees ? row('save', 'Discount', `− ${rupee(before - rupees)}`) : null,
          row('total', 'Total', rupee(rupees)),
          cloud.priceNote() ? h('p', 'muted fine', cloud.priceNote()) : null,
          test ? h('p', 'problem', 'Test mode: no real money is taken.') : null,
          button,
          status,
          h('p', 'muted fine', signedIn ? `The course will be added to ${cloud.account.user.email}. Payment is handled by Razorpay.` : 'You will sign in with Google first. Payment is handled by Razorpay.'),
          signedIn ? null : already,
        ),
      ),
      a('back', '#/', '‹ Back to the course'),
    ),
  );
}

/** The popup after paying, over the page the buyer lands on. `lesson` is where they start. */
export function paidPopup(receipt, lesson, here) {
  const course = COURSES.find((c) => c.id === cloud.COURSE);
  const fresh = Boolean(receipt.paymentId);
  const line = (name, value) => h('p', null, h('span', null, name), h('b', null, value));
  const box = h('dialog', 'paid');
  const go = h('button', 'btn accent', `Start Lesson ${lesson.number} →`);
  const stay = h('button', 'btn ghost', 'See all lessons');
  go.onclick = () => {
    box.close();
    location.hash = `#/${lesson.id}`;
  };
  stay.onclick = () => {
    box.close();
    location.hash = '#/';
  };
  const title = h('h2', null, fresh ? 'Payment successful' : 'You already have this course');
  title.id = 'paid-title';
  box.setAttribute('aria-labelledby', title.id);
  box.append(
    h('span', 'tick', '✓'),
    title,
    h('p', 'lead', fresh ? `Thank you! ${course.title} is now open for you.` : 'It was paid for earlier, so nothing was charged now.'),
    fresh
      ? h(
          'div',
          'receipt',
          line('Paid', rupee(receipt.amount / 100)),
          line('Date', new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })),
          line('Payment number', receipt.paymentId),
          line('Account', cloud.account.user.email),
        )
      : '',
    h('div', 'buttons', go, here ? '' : stay),
  );
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}

export function privacyPage(app) {
  const part = (title, text) => [h('h2', null, title), h('p', null, text)];
  app.className = '';
  app.replaceChildren(
    h(
      'article',
      'panel privacy',
      h('h1', null, 'Privacy notice'),
      ...part('What we keep', `When you sign in with Google, ${BRAND.name} receives your name, email address and picture link. When you set up your account we keep your first name, what you do (student, professional and so on), your age and, only if you give it, your school, college or workplace. For anyone under 18 we also keep that a parent or guardian agreed. While you learn we keep which lessons were finished, video position and quiz score. If you send feedback, we keep the message.`),
      ...part('Why we ask', 'To know who the course is helping and to make it better for them. Your age also tells us when a parent or guardian needs to agree. We do not ask where you live.'),
      ...part('Signing in', 'To keep accounts safe, our sign-in provider records when you sign in and the device’s internet address and browser.'),
      ...part('Who can see it', `You see your own records. The course teacher sees each learner’s first name and lessons. The people who run ${BRAND.name} can see everything above, including email addresses and payments. We do not sell or share this information, and there are no adverts.`),
      ...part('Where it is kept', 'With Supabase, our database provider, on servers in Mumbai, India.'),
      ...part('Payments', 'Razorpay takes payments. We keep the order and payment numbers, the amount and the date. We never see your card or UPI details.'),
      ...part('Removing it', 'Open your profile and choose Delete account. Your name, answers, progress and feedback are removed straight away. Payment records stay for our accounts, without your name or email.'),
      a('back', '#/', '‹ Back to the course'),
    ),
  );
}
