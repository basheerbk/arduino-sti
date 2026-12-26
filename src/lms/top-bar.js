// The account menu at the top right of every learner page: the person's picture and first name,
// opening Profile, My lessons and Log out. The public pages (home, course, blog) do not load
// Supabase, so the lesson pages keep a short note of who is signed in on this device (ME_KEY).
import { h } from '../ui/dialogs.js';
import { ME_KEY, PROGRESS_KEY, SETUP_KEY, SIMULATOR_KEY } from './config.js';

/** Who is signed in on this device, as the lesson pages last saw it. Null when signed out. */
export function me() {
  try {
    return JSON.parse(localStorage.getItem(ME_KEY));
  } catch {
    return null;
  }
}
/** Whether the person here has the simulator without the lessons, from their organisation.
    The lesson pages then lead to the simulator, and no page links to them. */
export const simulatorOnly = () => localStorage.getItem(SIMULATOR_KEY) === 'practice';
export const remember = (who) => localStorage.setItem(ME_KEY, JSON.stringify(who));
export const forget = () => localStorage.removeItem(ME_KEY);

/** Each word with a capital letter, for showing only: "muhammed basheer" shows as "Muhammed Basheer". */
const capital = (text) => text.replace(/(^|\s)(\S)/g, (_, gap, c) => gap + c.toUpperCase());
/** The whole name to show, from what they typed, then Google, then the email. */
const fullName = (who) => capital((who.name || who.googleName || who.email?.split('@')[0] || 'You').trim());
/** The first word of the name: "muhammed basheer" shows as "Muhammed". */
export const firstName = (who) => fullName(who).split(/\s+/)[0];

/** A small down arrow, drawn so it looks the same in every font. */
function caret() {
  const span = h('span', 'me-caret');
  span.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return span;
}

/** The photo from Google, or the first letter when there is none or it does not load. */
function face(who) {
  const letter = h('span', 'me-face', firstName(who).charAt(0));
  if (!who.picture) return letter;
  const img = Object.assign(h('img', 'me-face'), { src: who.picture, alt: '', referrerPolicy: 'no-referrer' });
  img.onerror = () => img.replaceWith(letter);
  return img;
}

const doneHere = () => {
  try {
    return Object.values(JSON.parse(localStorage.getItem(PROGRESS_KEY)) ?? {}).filter((p) => p?.done).length;
  } catch {
    return 0;
  }
};

let menus = 0;
/**
 * The button and its menu. `logOut` signs out in place (lesson pages); without it, Log out goes
 * through the lesson page, which saves any progress first. `extra` are [text, href] links shown in
 * the menu on phones only, where the bar has no room for them. `first` and `more` are [text, href]
 * links always shown, before and after the usual ones (the simulator adds Back to lesson and Home).
 */
export function accountMenu(who, { logOut, extra = [], first = [], more = [] } = {}) {
  const id = `me-menu-${++menus}`;
  const button = h('button', 'me-btn', face(who), h('span', 'me-name', firstName(who)), caret());
  Object.assign(button, { type: 'button', title: who.email ?? '' });
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', id);
  button.setAttribute('aria-label', `Account menu for ${firstName(who)}`);

  const item = (text, href, cls = '') => Object.assign(h('a', `me-item ${cls}`, ...[text].flat()), { href });
  const total = who.total && !simulatorOnly() ? h('span', 'me-count', `${doneHere()}/${who.total}`) : null;
  const out = logOut ? Object.assign(h('button', 'me-item me-out', 'Log out'), { type: 'button', onclick: logOut }) : item('Log out', '/learn.html#/logout', 'me-out');
  // Teachers see the same menu: the teaching tools live only at teach.makershop.in, unlinked.
  const links = [
    who.ready ? null : item('Finish setting up', '/learn.html#/welcome', 'me-todo'),
    ...first.map(([text, href]) => item(text, href)),
    item('Your profile', '/learn.html#/profile'),
    simulatorOnly() ? null : item(['My lessons', total], '/learn.html#/'),
    ...more.map(([text, href]) => item(text, href)),
  ];
  const menu = h(
    'div',
    'me-menu',
    h('div', 'me-head', h('b', null, fullName(who)), who.email ? h('small', null, who.email) : null),
    ...links,
    ...extra.map(([text, href]) => item(text, href, 'me-phone')),
    h('hr'),
    out,
  );
  menu.id = id;
  menu.hidden = true;
  const box = h('div', 'me', button, menu);

  const show = (open) => {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open && total) total.textContent = `${doneHere()}/${who.total}`;
  };
  button.onclick = () => show(menu.hidden);
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    show(false);
    button.focus();
  });
  // Closes on a click or tab outside it.
  document.addEventListener('pointerdown', (e) => !box.contains(e.target) && show(false));
  box.addEventListener('focusout', (e) => e.relatedTarget && !box.contains(e.relatedTarget) && show(false));
  return box;
}

/** For home, course and blog pages: puts the menu in `.who` once someone is signed in here. */
export function publicAccount() {
  const slot = document.querySelector('.top .who');
  if (!slot) return;
  // Marks the link to the page you are on, such as Blog on the blog list.
  for (const a of document.querySelectorAll('.top nav a')) if (!a.hash && a.pathname === location.pathname) a.setAttribute('aria-current', 'page');
  const signedOut = slot.innerHTML;
  const draw = () => {
    const who = me();
    if (who) return slot.replaceChildren(accountMenu(who, simulatorOnly() ? { first: [['Simulator', '/?practice']] } : {}));
    slot.innerHTML = signedOut;
    // Signed in before this menu existed: no note yet, until the next visit to a lesson.
    if (localStorage.getItem(SETUP_KEY)) slot.replaceChildren(Object.assign(h('a', 'btn accent', 'My course'), { href: '/learn.html' }));
  };
  draw();
  // Signed in or out in another tab.
  addEventListener('storage', (e) => [ME_KEY, SETUP_KEY, null].includes(e.key) && draw());
}
