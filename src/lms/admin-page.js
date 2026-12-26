// The admin page: the front page of admin.makershop.in (admin/index.html).
// First the login, with Google or with an email and password given out in Supabase; then learners, payments, organisations and course prices.
// Everything is read through the admin_ functions in supabase/admin.sql, which refuse anyone not in
// public.admins, so the page itself holds no secret and shows nothing to other accounts.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { h } from '../ui/dialogs.js';
import { lessons } from './site.js';
import { typeName } from './about.js';
import { organisations } from './admin-orgs.js';

// An internal tool: it opens only at admin.makershop.in (and on this computer while building).
if (!/^(admin\.makershop\.in|localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) location.replace('https://admin.makershop.in/');
if (location.hostname === 'admin.makershop.in' && location.pathname !== '/') history.replaceState(null, '', `/${location.hash}`);

// PKCE: Google sends the sign-in code back in the query string, and the client swaps it for a session.
const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
const $ = (id) => document.getElementById(id);
const rpc = async (name, args) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
};

/** Asks the server function that makes logins (supabase/functions/orgs). */
const invoke = async (body) => {
  const { data, error } = await db.functions.invoke('orgs', { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error ?? 'Could not reach the server. Check your internet connection and try again.');
  return data;
};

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

// Google: any Google account can sign in, but only one on the admin list gets past the check below.
$('google').onclick = async () => {
  problem.textContent = '';
  const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/` } });
  if (error) problem.textContent = 'Could not open Google sign-in. Try again.';
};

form.onsubmit = async (e) => {
  e.preventDefault();
  send.disabled = true;
  send.textContent = 'Logging in…';
  problem.textContent = '';
  try {
    const { error } = await db.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
    if (error) throw error;
    if (await rpc('is_admin')) return location.reload();
    await db.auth.signOut({ scope: 'local' });
    problem.textContent = 'This account is not an admin account.';
  } catch (err) {
    problem.textContent = WHY[err.code] ?? 'Could not log in. Check your internet connection and try again.';
  }
  send.disabled = false;
  send.textContent = 'Log in';
};

// ---------------------------------------------------------------- Helpers

const IST = 'Asia/Kolkata';
const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: IST });
const dayOf = new Intl.DateTimeFormat('en-CA', { timeZone: IST }); // 2026-12-20, for comparing days
const monthOf = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: IST });
const date = (t) => (t ? when.format(new Date(t)) : '—');
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const lessonName = (id) => lessons.find((l) => l.id === id);

/** How long ago, in words: "today", "3 days ago". */
function ago(t) {
  if (!t) return 'never';
  const days = Math.floor((Date.now() - new Date(t)) / 86400000);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return date(t);
}

/** A table built from text only: values never become markup. */
function table(head, rows, empty) {
  if (!rows.length) return h('p', 'muted empty', empty);
  return h(
    'table',
    null,
    h('thead', null, h('tr', null, ...head.map((t) => h('th', null, t)))),
    h('tbody', null, ...rows),
  );
}

const tag = (text, kind = '') => h('span', `tag ${kind}`, text);

// ---------------------------------------------------------------- Summary

function stats(people, payments) {
  const paid = payments.filter((p) => p.status === 'paid');
  const today = dayOf.format(new Date());
  const month = monthOf.format(new Date());
  const sum = (list) => rupees(list.reduce((s, p) => s + p.amount, 0));
  const learners = people.filter((p) => !p.teacher);
  const box = (label, value, note) => h('div', 'stat', h('b', null, value), h('span', null, label), note ? h('small', null, note) : null);
  $('stats').replaceChildren(
    box('Learners', String(learners.length), `${learners.filter((p) => p.last_active && Date.now() - new Date(p.last_active) < 7 * 86400000).length} active this week`),
    box('Paid learners', String(new Set(paid.map((p) => p.email ?? p.order_id)).size), `${payments.length - paid.length} unfinished checkouts`),
    box('Earned today', sum(paid.filter((p) => dayOf.format(new Date(p.paid_at ?? p.created_at)) === today))),
    box('This month', sum(paid.filter((p) => monthOf.format(new Date(p.paid_at ?? p.created_at)) === month))),
    box('All time', sum(paid), `${paid.length} payments`),
  );
}

// ---------------------------------------------------------------- Learners

let people = [];

async function openLearner(person, row) {
  const next = row.nextElementSibling;
  if (next?.classList.contains('more')) return next.remove();
  const cell = h('td', null, h('p', 'muted', 'Loading…'));
  cell.colSpan = 7;
  row.after(h('tr', 'more', cell));
  try {
    const done = new Map((await rpc('admin_progress', { learner: person.user_id })).map((g) => [g.lesson_id, g]));
    const grid = h(
      'ol',
      'lesson-grid',
      ...lessons.map((l) => {
        const g = done.get(l.id);
        const state = g?.done ? 'done' : g?.at_seconds > 0 ? 'started' : '';
        const tile = h('li', state, h('b', null, String(l.number)), h('span', null, l.headline));
        tile.title = g ? `${g.done ? 'Done' : 'Started'}${g.score != null ? ` · quiz ${g.score}%` : ''} · ${date(g.updated_at)}` : 'Not started';
        return tile;
      }),
    );
    cell.replaceChildren(
      h('p', 'muted', [`Account made ${date(person.joined)}`, `last signed in ${date(person.last_sign_in)}`, person.institution].filter(Boolean).join(' · ')),
      grid,
      h('p', 'legend', tag('Done', 'ok'), ' ', tag('Started', 'warm'), ' ', tag('Not started')),
    );
  } catch (err) {
    cell.replaceChildren(h('p', 'problem', `Could not load: ${err.message}`));
  }
}

function showLearners() {
  const q = $('find').value.trim().toLowerCase();
  const list = people.filter((p) => !q || [p.name, p.email, p.institution, typeName(p.learner_type)].join(' ').toLowerCase().includes(q));
  const rows = list.map((p) => {
    const row = h(
      'tr',
      'open',
      h('td', null, h('b', null, p.name || 'No name yet'), h('small', null, p.email ?? '')),
      h('td', null, typeName(p.learner_type) || '—', h('small', null, [p.age ? `age ${p.age}` : '', p.institution].filter(Boolean).join(' · '))),
      h('td', null, ago(p.joined)),
      h('td', null, ago(p.last_active)),
      h('td', null, h('meter', null), ` ${p.lessons_done}/${lessons.length}`),
      h('td', null, ...(p.courses.length ? p.courses.map((c) => tag(c, 'ok')) : [tag('Free')])),
      h('td', null, p.teacher ? tag('Teacher', 'deep') : null),
    );
    Object.assign(row.querySelector('meter'), { max: lessons.length, value: p.lessons_done });
    row.tabIndex = 0;
    row.setAttribute('aria-label', `${p.name || p.email}: show lessons`);
    row.onclick = () => openLearner(p, row);
    row.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openLearner(p, row));
    return row;
  });
  $('learner-list').replaceChildren(
    table(['Learner', 'I am a', 'Joined', 'Last active', 'Lessons done', 'Bought', ''], rows, q ? 'No one matches that search.' : 'No learners yet.'),
  );
}

// ---------------------------------------------------------------- Payments

let payments = [];

function showPayments() {
  const all = $('unpaid').checked;
  const rows = payments
    .filter((p) => all || p.status === 'paid')
    .map((p) =>
      h(
        'tr',
        null,
        h('td', null, date(p.paid_at ?? p.created_at)),
        h('td', null, h('b', null, p.name || 'No name'), h('small', null, p.email ?? 'Account deleted')),
        h('td', null, p.course_id),
        h('td', 'money', rupees(p.amount)),
        h('td', null, p.status === 'paid' ? tag('Paid', 'ok') : tag('Not paid', 'warm')),
        h('td', null, h('code', null, p.payment_id ?? p.order_id)),
      ),
    );
  $('payment-list').replaceChildren(table(['When', 'Learner', 'Course', 'Amount', 'Status', 'Razorpay id'], rows, 'No payments yet.'));
}

// ---------------------------------------------------------------- Courses

const STATUS = { live: 'Live: shown and on sale', soon: 'Coming soon: shown, not on sale', hidden: 'Hidden' };

function courseForm(c) {
  const input = (label, name, value, attrs = {}) => {
    const field = Object.assign(h('input', 'field'), { name, value: value ?? '', ...attrs });
    return h('label', null, label, field);
  };
  const shown = h('select', 'field', ...Object.entries(STATUS).map(([v, t]) => Object.assign(h('option', null, t), { value: v, selected: v === c.status })));
  shown.name = 'status';
  const save = h('button', 'btn accent', 'Save');
  const note = h('p', 'problem', '');
  const form = h(
    'form',
    'price-form',
    h('h2', null, c.title),
    h('p', 'muted', `Course id: ${c.id}`),
    h(
      'div',
      'course-fields',
      input('Price (₹)', 'price', c.price_inr, { type: 'number', min: 0, step: 1, required: true, inputMode: 'numeric' }),
      input('Earlier price, struck out (₹)', 'was', c.was_inr, { type: 'number', min: 1, step: 1, inputMode: 'numeric', placeholder: 'None' }),
      input('Note beside the price', 'note', c.price_note, { maxLength: 24, placeholder: 'One payment' }),
      h('label', null, 'Shown on the site', shown),
    ),
    note,
    save,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = form.elements;
    const price = Number(f.price.value);
    const was = f.was.value === '' ? null : Number(f.was.value);
    note.textContent = '';
    note.className = 'problem';
    if (!Number.isInteger(price) || price < 0) return (note.textContent = 'The price is a whole number of rupees, 0 or more.');
    if (was !== null && (!Number.isInteger(was) || was <= price)) return (note.textContent = 'The earlier price must be higher than the price. Leave it empty for none.');
    save.disabled = true;
    try {
      await rpc('admin_set_course', { course: c.id, price, was, note: f.note.value, shown: f.status.value });
      note.textContent = 'Saved. The site shows it on the next page load.';
      note.className = 'problem saved';
    } catch (err) {
      note.textContent = `Not saved: ${err.message}`;
    }
    save.disabled = false;
  };
  return form;
}

// ---------------------------------------------------------------- Sections

function route() {
  const id = ['learners', 'payments', 'organisations', 'courses'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'learners';
  for (const s of document.querySelectorAll('.panel')) s.hidden = s.id !== id;
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', a.hash === `#${id}`);
}

async function showDesk(user) {
  $('me').textContent = user.email;
  $('logout').onclick = async () => {
    await db.auth.signOut();
    location.replace(location.pathname);
  };
  $('find').oninput = showLearners;
  $('unpaid').onchange = showPayments;
  addEventListener('hashchange', route);
  route();
  $('desk').hidden = false;
  $('learner-list').replaceChildren(h('p', 'muted empty', 'Loading…'));
  organisations($('org-list'), { rpc, invoke, table, tag, ago }).catch((err) => $('org-list').replaceChildren(h('p', 'problem', `Could not load: ${err.message}`)));
  try {
    const [p, pay, courses] = await Promise.all([rpc('admin_learners'), rpc('admin_purchases'), rpc('admin_courses')]);
    people = p;
    payments = pay;
    stats(people, payments);
    showLearners();
    showPayments();
    $('course-list').replaceChildren(...courses.map(courseForm));
  } catch (err) {
    $('learner-list').replaceChildren(h('p', 'problem', `Could not load: ${err.message}`));
  }
}

// Back from Google: the sign-in code (or the reason it failed) is in the address.
const back = new URLSearchParams(location.search);
const failed = back.get('error_description');
db.auth.getSession().then(async ({ data }) => {
  if (back.has('code') || failed) history.replaceState(null, '', location.pathname + location.hash);
  const user = data.session?.user;
  if (user && (await rpc('is_admin').catch(() => false))) return showDesk(user);
  if (user) await db.auth.signOut({ scope: 'local' });
  $('login').hidden = false;
  if (user) problem.textContent = `${user.email} is not an admin account.`;
  else if (failed) problem.textContent = `Google sign-in did not finish: ${failed}`;
  email.focus();
});
