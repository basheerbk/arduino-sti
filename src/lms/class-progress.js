import { h } from '../ui/dialogs.js';

/** The teacher's table: each learner and how far they have got. */
export function classProgress(people, lessons) {
  if (!people.length) return h('p', 'lead', 'Nobody has signed in and added a name yet.');
  const row = (cells, tag = 'td') => h('tr', null, ...cells.map((c) => h(tag, null, c)));
  return h(
    'div',
    'panel',
    h(
      'table',
      null,
      row(['Learner', 'Lessons done', 'Latest'], 'th'),
      ...people.map((p) => row([p.name, `${p.done.length} of ${lessons.length}`, lessons.filter((l) => p.done.includes(l.id)).at(-1)?.headline ?? '–'])),
    ),
  );
}
