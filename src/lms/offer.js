// The enroll part of a course card on the public pages (home and course page): the price and
// Enroll now, Start free, or for someone enrolled their progress and Continue.
// Prices come from the payment function, which reads the courses table. Who is enrolled comes from
// the note the lesson pages keep on this device (top-bar.js), since these pages do not load Supabase.
import { h } from '../ui/dialogs.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { me, simulatorOnly } from './top-bar.js';

const CACHE = 'uno-prices';
let asking = null;

/** Every shown course's price as { id: { rupees, was, status } }, or null if it could not be asked. */
export function prices() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(CACHE));
    if (kept && Date.now() - kept.at < 5 * 60e3) return Promise.resolve(kept.list);
  } catch {
    // a broken copy: ask again
  }
  asking ??= fetch(`${SUPABASE_URL}/functions/v1/payments`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: '{"action":"info"}',
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((info) => {
      const list = Object.fromEntries((info.courses ?? []).map((c) => [c.id, c]));
      sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), list }));
      return list;
    })
    .catch(() => null);
  return asking;
}

const rupee = (n) => `₹${n.toLocaleString('en-IN')}`;

/**
 * The price: "₹1 incl. GST" on one line, the earlier price struck out and the discount below.
 * The discount is rounded down, so ₹1 off ₹4,870 says 99% off, never 100% (that would be free).
 */
export function priceTag({ rupees, was, note }) {
  const off = was > rupees ? Math.floor((1 - rupees / was) * 100) : 0;
  return h(
    'div',
    'price-tag',
    h('p', 'now', h('b', null, rupee(rupees)), h('span', 'note', note || 'one payment')),
    // Both prices are compared the same way, so the earlier one has no tax words of its own.
    was > rupees ? h('p', 'was', h('s', null, rupee(was)), off > 0 ? h('span', 'off', `${off}% off`) : null) : null,
  );
}
const a = (cls, href, text) => Object.assign(h('a', cls, text), { href });

/** Which of the card's states applies to this person and course. */
export function stateOf(course, price) {
  const who = me();
  const mine = who?.courses?.[course.id];
  if (who?.teacher) return { kind: 'teacher' };
  if (simulatorOnly()) return { kind: 'simulator' };
  if (mine?.enrolled) return { kind: mine.done >= mine.total ? 'completed' : 'enrolled', ...mine };
  if (!price) return { kind: 'unknown' };
  if (price.rupees > 0) return { kind: 'priced', rupees: price.rupees, was: price.was, note: price.note };
  return { kind: 'free' };
}

/**
 * The price line and buttons for one course, drawn at once from what is known and again when the
 * price arrives. `second` is the quieter button: [text, href].
 */
export function offer(course, { second }) {
  const box = h('div', 'offer-box');
  const draw = (price) => {
    const s = stateOf(course, price);
    const quiet = second && a('btn ghost', second[1], second[0]);
    const parts = {
      teacher: () => [h('p', 'status', h('span', 'pill', 'Teacher access')), a('btn accent', course.learn, 'Open lessons →'), quiet],
      simulator: () => [h('p', 'status', h('span', 'pill', 'Simulator access')), a('btn accent', '/?practice', 'Open the simulator →'), quiet],
      completed: () => [h('p', 'status', h('span', 'pill done', '✓ Completed'), h('span', null, `${s.done} of ${s.total} lessons`)), a('btn accent', course.learn, 'Review lessons →'), quiet],
      enrolled: () => [
        h('p', 'status', h('span', 'pill done', '✓ Enrolled'), h('span', null, `${s.done} of ${s.total} lessons done`)),
        meter(s.done, s.total),
        a('btn accent', s.next ? `${course.learn}#/${s.next.id}` : course.learn, s.next ? `Continue: Lesson ${s.next.number} →` : 'Continue →'),
        quiet,
      ],
      priced: () => [
        priceTag(s),
        a('btn accent', `${course.learn}#/enroll`, 'Enroll now →'),
        course.trial ? a('btn ghost', course.trial, 'Try Lesson 1 free') : quiet,
      ],
      free: () => [h('div', 'price-tag', h('p', 'now', h('b', null, 'Free'))), a('btn accent', course.learn, 'Start free →'), quiet],
      unknown: () => [a('btn accent', course.start ?? course.href, course.startText ?? 'View course →'), course.start ? quiet : null],
    }[s.kind]();
    box.dataset.state = s.kind;
    box.replaceChildren(...parts.slice(0, -2).filter(Boolean), h('div', 'buttons', ...parts.slice(-2).filter(Boolean)));
  };
  draw(null);
  prices().then((list) => draw(list?.[course.id] ?? null));
  // Signed in, out or enrolled in another tab.
  addEventListener('storage', () => prices().then((list) => draw(list?.[course.id] ?? null)));
  return box;
}

function meter(done, total) {
  const bar = h('span', 'meter', h('i'));
  bar.firstChild.style.width = `${Math.round((done / total) * 100)}%`;
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${done} of ${total} lessons done`);
  return bar;
}
