// The course project on Supabase. Sign-in appears once Google is switched on there.
// The publishable key is meant to be public; the rules in supabase/setup.sql protect the data.
// Never put the secret or service_role key here.
export const SUPABASE_URL = 'https://gmuacowremmxuhagoogu.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_s9W-nsYqhkn3TCZlY_V0_Q_TMl6YnUw';

/** Marks, on this device, that the signed-in person has finished setting up (read by gate.js). */
export const SETUP_KEY = 'uno-setup-done';
/** '1' or '0' on this device: whether the signed-in person is on the teacher list (read by gate.js). */
export const TEACHER_KEY = 'uno-teacher';
/** A learner's progress on this device. */
export const PROGRESS_KEY = 'uno-course-progress';
/** The lesson last opened in Teaching mode on this device. */
export const LAST_TAUGHT_KEY = 'uno-last-taught';
/** Set on the profile page: videos load only when played. Kept on this device. */
export const LOW_DATA_KEY = 'uno-low-data';
/** Who is signed in on this device, for the account menu on pages that do not load Supabase. */
export const ME_KEY = 'uno-me';
