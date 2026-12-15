// The simulator opens only for signed-in people. This checks for a saved sign-in and sends everyone
// else to sign in (or to finish setting up), then brings them back to the same address.
// Teaching mode is only for accounts on the teacher list; anyone else gets the teachers' login page.
// It is a screen lock, not protection: the files themselves are public.
import { SUPABASE_URL, SETUP_KEY, TEACHER_KEY } from './config.js';
import { teachSite, toTeachSite } from './teach-site.js';

export const SESSION_KEY = SUPABASE_URL && `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const signedIn = SESSION_KEY && localStorage.getItem(SESSION_KEY);
const mark = localStorage.getItem(TEACHER_KEY);
// Teaching is offered only on teach.makershop.in; on the learners' site a teacher is a learner.
export const isTeacher = teachSite && (!SESSION_KEY || mark === '1');

const query = new URLSearchParams(location.search);
// Teaching mode lives on teach.makershop.in only.
const moved = query.has('teach') && toTeachSite();
// No mark yet means the course site has not looked this person up, so they pass through it once.
const teacherHere = signedIn && isTeacher; // a teacher has no learner profile to set up
if (moved) {
  // on its way to teach.makershop.in
} else if (SESSION_KEY && query.has('teach') && !teacherHere) location.replace('/teach/');
else if (SESSION_KEY && !teacherHere && !(signedIn && localStorage.getItem(SETUP_KEY) && mark)) {
  sessionStorage.setItem('after-login', location.pathname + location.search + location.hash);
  location.replace(signedIn ? '/learn.html#/welcome' : '/learn.html#/signin');
}
