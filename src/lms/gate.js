// The simulator opens only for signed-in people. This checks for a saved sign-in and sends everyone
// else to sign in (or to finish setting up), then brings them back to the same address.
// A lesson in Teaching mode (/teach) opens for anyone who has the address, for now. Only teachers are
// offered it inside the simulator.
// It is a screen lock, not protection: the files themselves are public.
import { SUPABASE_URL, SETUP_KEY, TEACHER_KEY } from './config.js';

export const SESSION_KEY = SUPABASE_URL && `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const signedIn = SESSION_KEY && localStorage.getItem(SESSION_KEY);
const mark = localStorage.getItem(TEACHER_KEY);
export const isTeacher = !SESSION_KEY || mark === '1';

const query = new URLSearchParams(location.search);
const openToAll = query.has('teach') && /^c(0[1-9]|[12]\d|3[01])$/.test(query.get('class'));
// No mark yet means the course site has not looked this person up, so they pass through it once.
if (!openToAll && SESSION_KEY && !(signedIn && localStorage.getItem(SETUP_KEY) && mark)) {
  sessionStorage.setItem('after-login', location.pathname + location.search + location.hash);
  location.replace(signedIn ? '/learn.html#/welcome' : '/learn.html#/signin');
}
