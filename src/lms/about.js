// The "about you" answers from the setup screen, as saved in public.profiles and shown on the
// profile and admin pages. The keys must match the checks in supabase/about-you.sql (age is a number).

export const TYPES = [
  ['school', 'School student'],
  ['college', 'College student'],
  ['professional', 'Working professional'],
  ['hobbyist', 'Hobbyist'],
  ['teacher', 'Teacher'],
  ['parent', 'Parent'],
];

/** Under this age a parent's or guardian's agreement is needed. */
export const ADULT = 18;

const name = (list) => (key) => list.find(([k]) => k === key)?.[1] ?? '';
export const typeName = name(TYPES);

/** The version of the privacy notice the setup screen agrees to (auth-pages.js privacyPage). */
export const NOTICE = '2026-12-22';
