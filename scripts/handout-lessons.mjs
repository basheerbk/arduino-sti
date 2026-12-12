// What each printed handout says. make-handout.mjs lays it out.
// The words are in src/course/module-1.js (classes 2 to 7) and src/course/more-lessons.js (the rest).
// Text may use <b>. Diagrams are described as data and drawn by make-handout.mjs:
//   { chain: [[title, sub, tone]], labels: [..] }   blocks joined by arrows
//   { flow: [[title, sub, tone]], back: i, note }   program steps, looping back to step i
//   { bar: [[label, size, colour]], axis }          a timeline
//   { cells: [[top, bottom]], name }                a row of boxes (an array)
//   { waves: [[label, cycles]] }                    square waves
//   'breadboard' | 'led'                            fixed drawings
// Tones: 'dark' | 'warm' | 'soft' | 'grey'.

import { MODULE_1 } from '../src/course/module-1.js';
import { MORE } from '../src/course/more-lessons.js';
import { cards, handSteps } from '../src/course/blocks.js';

/** A lesson of more-lessons.js in the shape used above. */
const fromSpec = (l) => ({
  ...l,
  name: l.title.replace(/^Project: /, ''),
  parts: cards(l),
  steps: l.handSteps ?? ['Keep the Arduino unplugged while you build.', ...handSteps(l)],
});

export const HANDOUTS = {
  ...MODULE_1,
  ...Object.fromEntries(Object.entries(MORE).map(([id, l]) => [id, fromSpec(l)])),
};
