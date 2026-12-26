// The Organisations part of the admin page: schools and companies, and the login IDs made for them.
// Reads and small changes go through the admin_ functions in supabase/orgs.sql. New logins and new
// passwords come from the server function supabase/functions/orgs, which shows each password once.
import { h } from '../ui/dialogs.js';
import { lessons } from './site.js';
import { longDay } from './about.js';

const AT_ONCE = 25; // logins per request, as in supabase/functions/orgs/handler.js
const SITE = 'makershop.in/org';

/** Today in India, as '2026-12-26'. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const shift = (day, years, days) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** The last day of a year that starts on `day`. */
const oneYear = (day) => shift(day, 1, -1);

const field = (label, props, hint) => {
  const input = Object.assign(h('input', 'field'), { required: true, ...props });
  return h('label', null, label, input, hint ? h('small', 'muted', hint) : null);
};
const choice = (name, options, value) => {
  const select = h('select', 'field', ...options.map(([v, t]) => Object.assign(h('option', null, t), { value: v, selected: v === value })));
  select.name = name;
  return select;
};
const ACCESS = [['simulator', 'Simulator only'], ['course', 'Simulator and course']];
const button = (cls, text, onclick) => Object.assign(h('button', `btn ${cls}`, text), { type: 'button', onclick });

/** `tools` are the admin page's own helpers: { rpc, invoke, table, tag, ago }. */
export function organisations(box, { rpc, invoke, table, tag, ago }) {
  const list = h('div', 'table');
  const fresh = h('div', 'new-logins'); // passwords just made, until they are saved or closed
  let orgs = [];

  // ---------------------------------------------------------------- Passwords just made

  let unsaved = false;
  addEventListener('beforeunload', (e) => unsaved && e.preventDefault());

  const cards = document.body.appendChild(h('div', 'cards')); // seen on paper only
  function showNew(org, made, missing = 0) {
    unsaved = true;
    const saved = () => (unsaved = false);
    const download = () => {
      const line = (cells) => cells.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',');
      const text = ['Login ID,Password,Student or member,Sign in at,Works until', ...made.map((m) => line([m.login, m.password, '', SITE, longDay(org.ends_on)]))].join('\r\n');
      const link = Object.assign(h('a'), { href: URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' })), download: `${org.code}-logins.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      saved();
    };
    const print = () => {
      cards.replaceChildren(
        ...made.map((m) =>
          h('div', 'login-slip', h('b', null, org.name), h('p', null, 'Sign in at ', h('b', null, SITE)), h('p', null, 'Login ID ', h('code', null, m.login)), h('p', null, 'Password ', h('code', null, m.password)), h('small', null, `Works until ${longDay(org.ends_on)}`)),
        ),
      );
      window.print();
      saved();
    };
    const close = () => {
      if (unsaved && !confirm('You have not downloaded or printed these passwords. They cannot be shown again.\n\nClose anyway?')) return;
      saved();
      fresh.replaceChildren();
      cards.replaceChildren();
    };
    fresh.replaceChildren(
      h('h2', null, `${made.length} login${made.length === 1 ? '' : 's'} for ${org.name}`),
      h('p', 'warn', 'Save this list now. The passwords are shown only once.'),
      missing ? h('p', 'problem', `${missing} could not be made. Open the organisation below and add them again.`) : '',
      h('div', 'actions', button('accent', 'Download list', download), button('ghost', 'Print cards', print), button('ghost', 'Close', close)),
      h('div', 'table short', table(['Login ID', 'Password'], made.map((m) => h('tr', null, h('td', null, h('b', null, m.login)), h('td', null, h('code', null, m.password)))), '')),
    );
    fresh.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** Runs a request in parts of 25 and collects the passwords. Keeps what was made if a later part fails. */
  async function inParts(total, ask, onCount) {
    const made = [];
    for (let asked = 0; asked < total; asked += AT_ONCE) {
      try {
        made.push(...(await ask(asked, Math.min(AT_ONCE, total - asked))).made);
      } catch (e) {
        if (!made.length) throw e;
        break;
      }
      onCount(made.length);
    }
    return made;
  }
  const makeLogins = (code, count, onCount) => inParts(count, (_, n) => invoke({ action: 'logins', code, count: n }), onCount);

  // ---------------------------------------------------------------- A new organisation

  function addForm() {
    const start = today();
    const note = h('p', 'problem');
    const go = h('button', 'btn accent', 'Create logins');
    const form = h(
      'form',
      'price-form',
      h('h2', null, 'Add an organisation'),
      h(
        'div',
        'course-fields',
        field('Name', { name: 'title', maxLength: 80, placeholder: 'Govt HSS Kozhikode' }),
        field('Short code', { name: 'code', maxLength: 10, placeholder: 'GHSS', autocomplete: 'off', pattern: '[A-Za-z][A-Za-z0-9]{1,9}', title: '2 to 10 letters or digits, starting with a letter' }, 'IDs start with it: GHSS-001'),
        field('How many logins', { name: 'count', type: 'number', min: 1, max: 999, step: 1, value: 30, inputMode: 'numeric' }),
        h('label', null, 'Access', choice('access', ACCESS)),
        field('First day', { name: 'starts', type: 'date', value: start }),
        field('Last day', { name: 'ends', type: 'date', value: oneYear(start) }, 'One year, unless you change it'),
      ),
      note,
      go,
    );
    const f = form.elements;
    let ownEnd = false; // the last day follows the first until it is changed by hand
    f.ends.oninput = () => (ownEnd = true);
    f.starts.oninput = () => !ownEnd && f.starts.value && (f.ends.value = oneYear(f.starts.value));
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (unsaved) return (note.textContent = 'First download, print or close the passwords above.');
      const org = { code: f.code.value.trim().toUpperCase(), name: f.title.value.trim(), course: f.access.value === 'course', starts_on: f.starts.value, ends_on: f.ends.value };
      const count = Number(f.count.value);
      note.textContent = '';
      if (org.ends_on < org.starts_on) return (note.textContent = 'The last day must be after the first day.');
      go.disabled = true;
      go.textContent = 'Creating…';
      try {
        await invoke({ action: 'create', code: org.code, name: org.name, course: org.course, starts: org.starts_on, ends: org.ends_on });
        const made = await makeLogins(org.code, count, (n) => (go.textContent = `Creating… ${n} of ${count}`));
        showNew(org, made, count - made.length);
        form.reset();
        [f.starts.value, f.ends.value, ownEnd] = [start, oneYear(start), false];
      } catch (err) {
        note.textContent = err.message;
      }
      go.disabled = false;
      go.textContent = 'Create logins';
      load();
    };
    return form;
  }

  // ---------------------------------------------------------------- The list, and one organisation opened

  function state(o) {
    const now = today();
    if (!o.active) return tag('Switched off');
    if (now < o.starts_on) return tag(`Starts ${longDay(o.starts_on)}`);
    if (now > o.ends_on) return tag('Ended', 'warm');
    return o.ends_on <= shift(now, 0, 30) ? tag('Ends soon', 'warm') : tag('Active', 'ok');
  }

  function editForm(o) {
    const on = Object.assign(h('input'), { type: 'checkbox', name: 'on', checked: o.active });
    const note = h('p', 'problem');
    const save = h('button', 'btn accent', 'Save');
    const renew = button('ghost', 'Add one year', () => {
      // From the day after the last day, or from today if it already ended.
      const from = shift(form.elements.ends.value, 0, 1);
      form.elements.ends.value = oneYear(from > today() ? from : today());
      note.className = 'problem';
      note.textContent = 'Press Save to keep the new date.';
    });
    const form = h(
      'form',
      null,
      h(
        'div',
        'course-fields',
        field('Name', { name: 'title', maxLength: 80, value: o.name }),
        h('label', null, 'Access', choice('access', ACCESS, o.course ? 'course' : 'simulator')),
        field('First day', { name: 'starts', type: 'date', value: o.starts_on }),
        field('Last day', { name: 'ends', type: 'date', value: o.ends_on }),
      ),
      h('label', 'check', on, 'Switched on: its logins work'),
      note,
      h('div', 'actions', save, renew),
    );
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = form.elements;
      note.className = 'problem';
      if (f.ends.value < f.starts.value) return (note.textContent = 'The last day must be after the first day.');
      save.disabled = true;
      try {
        await rpc('admin_set_org', { which: o.code, title: f.title.value, with_course: f.access.value === 'course', first_day: f.starts.value, last_day: f.ends.value, is_on: on.checked });
        await load(o.code);
      } catch (err) {
        note.textContent = `Not saved: ${err.message}`;
        save.disabled = false;
      }
    };
    return form;
  }

  /** One organisation: its settings, more logins, and each login. */
  function detail(o, logins) {
    const note = h('p', 'problem');
    /** Runs a button's work, with what went wrong shown below. */
    const doing = (work) => async (e) => {
      const b = e.currentTarget;
      if (unsaved) return (note.textContent = 'First download, print or close the passwords above.');
      note.textContent = '';
      b.disabled = true;
      try {
        await work(b);
      } catch (err) {
        note.textContent = err.message;
      }
      b.disabled = false;
    };
    const reset = (ids, b) => inParts(ids.length, (from, n) => invoke({ action: 'reset', logins: ids.slice(from, from + n) }), (n) => ids.length > 1 && (b.textContent = `${n} of ${ids.length}`));

    const count = Object.assign(h('input', 'field count'), { type: 'number', min: 1, max: 999, value: 5 });
    count.setAttribute('aria-label', 'How many more logins');
    const more = button('ghost', 'Add logins');
    more.onclick = doing(async (b) => {
      const n = Number(count.value);
      if (!Number.isInteger(n) || n < 1 || n + logins.length > 999) throw new Error('Type how many logins to add. An organisation can have up to 999.');
      const made = await makeLogins(o.code, n, (k) => (b.textContent = `${k} of ${n}`));
      showNew(o, made, n - made.length);
      await load(o.code);
    });
    const all = button('ghost', 'New passwords for all');
    all.onclick = doing(async (b) => {
      if (!confirm(`Make new passwords for all ${logins.length} logins of ${o.name}?\n\nThe old passwords stop working at once, and everyone is signed out.`)) return;
      const made = await reset(logins.map((l) => l.login), b);
      showNew(o, made, logins.length - made.length);
      b.textContent = 'New passwords for all';
    });
    const rows = logins.map((l) => {
      const one = button('ghost small', 'New password');
      one.onclick = doing(async (b) => {
        if (!confirm(`Make a new password for ${l.login}?\n\nThe old one stops working at once.`)) return;
        const made = await reset([l.login], b);
        if (!made.length) throw new Error('Could not make a new password. Try again.');
        showNew(o, made);
      });
      const flip = button('ghost small', l.active ? 'Switch off' : 'Switch on');
      flip.onclick = doing(async () => {
        await rpc('admin_set_login', { which: l.login, is_on: !l.active });
        await load(o.code);
      });
      return h('tr', null, h('td', null, h('b', null, l.login), h('small', null, l.name ?? '')), h('td', null, ago(l.last_sign_in)), o.course ? h('td', null, `${l.lessons_done}/${lessons.length}`) : null, h('td', null, l.active ? tag('On', 'ok') : tag('Off')), h('td', 'buttons', one, flip));
    });
    return h('div', null, editForm(o), h('div', 'actions', count, more, all), note, h('div', 'table', table(['Login', 'Last signed in', ...(o.course ? ['Lessons done'] : []), '', ''], rows, 'No logins yet.')));
  }

  async function open(o, row) {
    const cell = h('td', null, h('p', 'muted', 'Loading…'));
    cell.colSpan = 5;
    row.after(h('tr', 'more', cell));
    try {
      cell.replaceChildren(detail(o, await rpc('admin_org_logins', { which: o.code })));
    } catch (err) {
      cell.replaceChildren(h('p', 'problem', `Could not load: ${err.message}`));
    }
  }

  /** Reads the list again. `opened` is the code of the one to show open. */
  async function load(opened) {
    orgs = await rpc('admin_orgs');
    let work = null;
    const rows = orgs.map((o) => {
      const row = h('tr', 'open', h('td', null, h('b', null, o.name), h('small', null, o.code)), h('td', null, o.course ? 'Simulator and course' : 'Simulator only'), h('td', null, `${o.used} of ${o.logins} used`), h('td', null, longDay(o.ends_on)), h('td', null, state(o)));
      const toggle = () => (row.nextElementSibling?.classList.contains('more') ? row.nextElementSibling.remove() : open(o, row));
      row.tabIndex = 0;
      row.setAttribute('aria-label', `${o.name}: show logins`);
      row.onclick = toggle;
      row.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle());
      if (o.code === opened) work = () => open(o, row);
      return row;
    });
    list.replaceChildren(table(['Organisation', 'Access', 'Logins', 'Last day', ''], rows, 'No organisations yet.'));
    await work?.();
  }

  box.replaceChildren(fresh, list, addForm());
  return load();
}
