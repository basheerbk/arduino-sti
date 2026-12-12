// What a lesson step adds, so it can be pointed at: the holes and pins to glow, and the
// code lines to highlight.
import { stepState } from './lessons.js';

const holeName = (part, pin) => {
  if (part.type === 'uno') return /^\d+$/.test(pin) ? `pin ${pin}` : pin.replace(/\.\d$/, '');
  const rail = /^([tb])([pn])(\d+)$/.exec(pin);
  return rail ? `${rail[2] === 'p' ? '+' : '–'} rail ${rail[3]}` : pin;
};

/** Labels sit outwards from each other, so those of neighbouring holes don't overlap. */
function sides(editor, spots) {
  const at = spots.map((s) => editor.pinPos(s.part, s.pin));
  if (at.length !== 2 || !at[0] || !at[1]) return spots;
  const flat = Math.abs(at[0].x - at[1].x) >= Math.abs(at[0].y - at[1].y);
  const axis = flat ? 'x' : 'y';
  const first = at[0][axis] <= at[1][axis] ? 0 : 1;
  spots[first].side = flat ? 'left' : 'above';
  spots[1 - first].side = flat ? 'right' : 'below';
  return spots;
}

/**
 * One guide per step: { spots: [{part, pin, label, side}], paths: [[ref | [x, y], ...]] }, or null.
 * Call while the finished circuit is loaded in the editor.
 */
export function buildGuides(editor, lesson) {
  const plugged = [...editor.netlist.plugged];
  const ref = (key) => {
    const [part, pin] = key.split(':');
    return { part, pin };
  };
  const spot = (r, extra = '') => ({ ...r, label: holeName(editor.part(r.part), r.pin) + extra });

  return lesson.steps.map((step) => {
    const spots = [];
    const paths = [];
    for (const id of step.parts ?? []) {
      const led = editor.part(id)?.type === 'led';
      const pins = plugged.filter(([pinKey]) => pinKey.startsWith(`${id}:`)).map(([pinKey, holeKey]) => ({ pin: ref(pinKey).pin, hole: ref(holeKey) }));
      const found = pins.map((p) => spot(p.hole, led ? (p.pin === 'A' ? ' (long leg)' : ' (short leg)') : ''));
      if (found.length > 2) {
        // A module's pins sit side by side: name the two ends only, or the labels pile up.
        const ends = sides(editor, [found[0], found.at(-1)]);
        for (const middle of found.slice(1, -1)) middle.label = '';
        spots.push(ends[0], ...found.slice(1, -1), ends[1]);
      } else spots.push(...sides(editor, found));
      if (found.length === 2) paths.push([pins[0].hole, pins[1].hole]);
    }
    for (const id of step.wires ?? []) {
      const w = editor.project.wires.find((x) => x.id === id);
      if (!w) continue;
      spots.push(...sides(editor, [spot(w.from), spot(w.to)]));
      paths.push([w.from, ...w.points, w.to]);
    }
    return spots.length ? { spots, paths } : null;
  });
}

// Compared without comments and spacing, so re-aligning a comment doesn't count as a change.
const bare = (line) => line.replace(/\/\/.*$/, '').replace(/\s+/g, '');

/** Indexes (from 0) of the lines in `after` that carry code `before` didn't have. */
export function addedLines(before, after) {
  // Blank and comment-only lines take no part, or they would match instead of real code.
  const a = before.split('\n').map(bare).filter(Boolean);
  const at = []; // line index in `after` of each entry of b
  const b = after.split('\n').map(bare).filter((line, i) => line && at.push(i));
  // Longest common subsequence: the lines that stayed.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const added = [];
  for (let i = 0, j = 0; j < b.length; ) {
    if (i < a.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else {
      if (b[j] !== '}') added.push(at[j]);
      j++;
    }
  }
  return added;
}

/** The code after step `index` and which of its lines that step added. */
export function codeChange(lesson, index) {
  const after = stepState(lesson, index).code;
  const changed = index > 0 && !!lesson.steps[index].code && !lesson.steps[index].start;
  return { code: after, lines: changed ? addedLines(stepState(lesson, index - 1).code, after) : [] };
}
