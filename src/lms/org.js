// Pages for people whose school, college or company gave them a login ID and password (makershop.in/org).
// The logins are made on the admin page (admin-orgs.js); the rules are in supabase/orgs.sql.
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
import { next } from './auth-pages.js';
import { longDay } from './about.js';
import { PROGRESS_KEY, FREE_LESSON } from './config.js';

const a = (className, href, text) => Object.assign(h('a', className, text), { href });

/** Why a login does not open anything, in words. */
function reason({ state, name, starts_on: starts, ends_on: ends }) {
  if (state === 'elsewhere') return 'You were signed out here. This login was used on another device, or it has a new password.';
  if (state === 'ended') return `The access for ${name} ended on ${longDay(ends)}. Your progress is saved. Ask them about renewing it.`;
  if (state === 'early') return `The access for ${name} starts on ${longDay(starts)}.`;
  return 'This login is switched off. Ask the person who gave it to you.';
}
const WHY = {
  invalid_credentials: 'The login ID or password is wrong. Check them on your card.',
  over_request_rate_limit: 'Many people are signing in right now. Wait a minute, then try again.',
};

export function orgPage(app) {
  const { user, org, closed, childName } = cloud.account;
  app.className = '';
  if (user) {
    // On a shared computer this is often the person before, who did not log out.
    const out = h('button', 'btn ghost', 'Log out and use another login');
    out.onclick = () => cloud.signOut(PROGRESS_KEY);
    return app.replaceChildren(
      h('section', 'panel setup', h('h1', null, 'Is this you?'), h('p', null, `This device is signed in as ${[childName, org?.login ?? user.email].filter(Boolean).join(', ')}.`), h('div', 'actions', a('btn accent', org && !org.course ? '/?practice' : '#/', 'Yes, continue'), out)),
    );
  }
  const field = (props) => Object.assign(h('input', 'field'), { required: true, spellcheck: false, ...props });
  const id = field({ name: 'login', autocomplete: 'username', placeholder: 'GHSS-001', value: cloud.orgHere()?.login ?? '' });
  const word = field({ name: 'password', type: 'password', autocomplete: 'current-password' });
  // Phones: capitals for the ID, none for the password.
  id.setAttribute('autocapitalize', 'characters');
  word.setAttribute('autocapitalize', 'none');
  const show = Object.assign(h('input'), { type: 'checkbox', onchange: () => (word.type = show.checked ? 'text' : 'password') });
  const problem = h('p', 'problem', closed ? reason(closed) : '');
  problem.setAttribute('role', 'alert');
  const send = h('button', 'btn accent', 'Sign in');
  const google = Object.assign(h('button', 'link', 'Continue with Google'), { type: 'button', onclick: () => cloud.signIn() });
  const form = h(
    'form',
    'panel setup',
    h('h1', null, 'Sign in with your login ID'),
    h('p', 'muted', 'Your school, college or company gave you an ID and a password.'),
    problem,
    h('label', 'heading', 'Login ID', id),
    h('label', 'heading', 'Password', word),
    h('label', 'check', show, h('span', null, 'Show password')),
    send,
    h('p', 'muted', 'Learning on your own? ', google),
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    problem.textContent = '';
    send.disabled = true;
    send.textContent = 'Signing in…';
    try {
      const got = await cloud.orgSignIn(id.value, word.value, PROGRESS_KEY, () => (send.textContent = 'Many people are signing in. Please wait…'));
      if (got.state === 'open') {
        if (!next.peek()) next.remember(got.course ? '#/' : '#/simulator');
        history.replaceState(null, '', '#/');
        return location.reload();
      }
      problem.textContent = reason(got);
    } catch (err) {
      problem.textContent = WHY[err.code] ?? 'Could not sign in. Check your internet connection and try again.';
    }
    send.disabled = false;
    send.textContent = 'Sign in';
  };
  app.replaceChildren(form);
  (id.value ? word : id).focus();
}

/** For members with the simulator only: a lesson, or the cart. */
export function notCoveredPage(app, lesson) {
  const { org } = cloud.account;
  app.className = '';
  app.replaceChildren(
    h(
      'section',
      'panel setup',
      h('h1', null, lesson ? `Lesson ${lesson.number} is not in your access` : 'The lessons are not in your access'),
      h('p', null, `${org.name} gave you the simulator and Lesson 1. Ask them if you also need the full course.`),
      h('div', 'actions', a('btn accent', '/?practice', 'Open the simulator'), a('btn ghost', `#/${FREE_LESSON}`, 'Lesson 1')),
      a('back', '#/', '‹ All lessons'),
    ),
  );
}
