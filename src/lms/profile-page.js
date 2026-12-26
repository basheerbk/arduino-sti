// The learner's profile: who is signed in, their progress, settings, feedback and deleting the account.
import { h } from '../ui/dialogs.js';
import * as cloud from './account.js';
import { next } from './auth-pages.js';
import { LOW_DATA_KEY } from './config.js';
import { typeName, longDay } from './about.js';

const link = (cls, href, ...kids) => Object.assign(h('a', cls, ...kids), { href });

/** Google's picture, or the first letter of the name if there is none or it does not load. */
function avatar(name, url) {
  const letter = h('span', 'avatar', (name || '?').trim().charAt(0).toUpperCase());
  if (!url) return letter;
  const img = Object.assign(h('img', 'avatar'), { src: url, alt: '', referrerPolicy: 'no-referrer' });
  img.onerror = () => img.replaceWith(letter);
  return img;
}

/** A row: what it is, a short line under it, and its control on the right. */
const row = (title, text, control) => h('div', 'row', h('div', null, h('b', null, title), text ? h('p', 'muted', text) : null), control ?? null);

/** An on/off switch kept on this device. */
function toggle(key, label) {
  const input = Object.assign(h('input'), { type: 'checkbox', checked: localStorage.getItem(key) === '1' });
  input.setAttribute('aria-label', label);
  input.onchange = () => (input.checked ? localStorage.setItem(key, '1') : localStorage.removeItem(key));
  return h('label', 'switch', input, h('span'));
}

function feedbackBox() {
  const text = Object.assign(h('textarea', 'field'), { rows: 4, maxLength: 2000, placeholder: 'What do you like, what is hard, or what should we add?' });
  text.setAttribute('aria-label', 'Your feedback');
  const send = h('button', 'btn', 'Send');
  const note = h('p', 'muted');
  const form = h('form', 'feedback', text, h('div', 'actions', send), note);
  text.oninput = () => (note.textContent = '');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const message = text.value.trim();
    if (!message) {
      note.className = 'problem';
      note.textContent = 'Write a message first.';
      return text.focus();
    }
    send.disabled = true;
    try {
      await cloud.sendFeedback(message);
      text.value = '';
      note.className = 'muted';
      note.textContent = 'Thank you. Your message was sent.';
    } catch (err) {
      note.className = 'problem';
      note.textContent = `Could not send: ${err.message}`;
    }
    send.disabled = false;
  };
  return form;
}

function deleteBox(progressKey) {
  const word = Object.assign(h('input', 'field'), { autocomplete: 'off', spellcheck: false });
  word.setAttribute('aria-label', 'Type DELETE to confirm');
  const go = h('button', 'btn danger', 'Delete my account');
  const note = h('p', 'problem');
  const open = h('button', 'btn ghost danger-line', 'Delete account…');
  const box = h(
    'form',
    'confirm-delete',
    h('p', null, 'This removes your name, lesson progress, quiz scores and feedback. It cannot be undone. Payment records are kept for the accounts, without your name.'),
    h('label', 'heading', 'Type DELETE to confirm', word),
    go,
    note,
  );
  box.hidden = true;
  open.onclick = () => {
    box.hidden = false;
    open.hidden = true;
    word.focus();
  };
  word.oninput = () => (note.textContent = '');
  box.onsubmit = async (e) => {
    e.preventDefault();
    if (word.value.trim() !== 'DELETE') {
      note.textContent = 'Type DELETE in capital letters.';
      return word.focus();
    }
    go.disabled = true;
    try {
      await cloud.deleteAccount(progressKey);
      location.replace('/');
    } catch (err) {
      go.disabled = false;
      note.textContent = `Could not delete: ${err.message}`;
    }
  };
  return h('div', null, open, box);
}

/** `done` and `total` count lessons; `up` is the next lesson to open. */
export function profilePage(app, { done, total, up, progressKey }) {
  const { user, childName, teacher, about, org } = cloud.account;
  const noLessons = org && !org.course; // the simulator only
  const meta = user.user_metadata ?? {};
  const since = new Date(user.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const edit = link('btn ghost', '#/welcome', 'Edit');
  // The setup form comes back here once saved.
  edit.onclick = () => next.remember('#/profile');
  const bar = h('span', 'bar', h('i'));
  bar.firstChild.style.width = `${(done / total) * 100}%`;

  app.className = '';
  app.replaceChildren(
    h(
      'section',
      'profile',
      noLessons ? link('back', '/?practice', '‹ Back to the simulator') : link('back', '#/', '‹ All lessons'),
      h('h1', null, 'Your profile'),
      h(
        'div',
        'panel who-card',
        avatar(childName || meta.full_name, meta.avatar_url ?? meta.picture),
        h('div', null, h('b', null, childName || meta.full_name || 'Learner'), h('p', 'muted', org?.login ?? user.email ?? ''), h('p', 'muted', `Member since ${since}`)),
        Object.assign(h('button', 'btn danger log-out'), { type: 'button', textContent: 'Log out', onclick: () => cloud.signOut(progressKey, '/') }),
      ),
      noLessons ? null : h(
        'div',
        'panel',
        h('h2', null, 'Your course'),
        h('p', null, h('b', null, `${done} of ${total}`), ' lessons done'),
        bar,
        h('div', 'actions', link('btn accent', `#/${up.id}`, `${done ? 'Continue' : 'Start'}: Lesson ${up.number} · ${up.headline}`)),
      ),
      h(
        'div',
        'panel',
        h('h2', null, 'Your details'),
        row(org ? 'First name or nickname' : 'First name', childName || 'Not set', edit),
        ...(org
          ? [row('Access from', org.name), row('Includes', org.course ? 'All lessons and the simulator' : 'The simulator'), row('Works until', longDay(org.ends_on))]
          : [row('I am a', typeName(about.type) || 'Not set'), row('Age', about.age ? String(about.age) : 'Not set'), row('School, college or workplace', about.institution || 'Not given')]),
        noLessons ? null : row('Language', 'Lessons are taught in Malayalam. Notes and code are in simple English.'),
      ),
      h(
        'div',
        'panel',
        h('h2', null, 'Settings'),
        noLessons ? null : row('Low data use', 'Videos load only when you press play. Saved on this device.', toggle(LOW_DATA_KEY, 'Low data use')),
        row('Privacy notice', 'What we keep and who can see it.', link('btn ghost', '#/privacy', 'Read')),
      ),
      h('div', 'panel', h('h2', null, 'Send feedback'), h('p', 'muted', 'Tell us what you like or what we can make better.'), feedbackBox()),
      teacher || org ? null : h('div', 'panel danger-zone', h('h2', null, 'Delete account'), h('p', 'muted', 'Remove your account and everything saved with it.'), deleteBox(progressKey)),
    ),
  );
}
