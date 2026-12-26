// The simulator opens for people with the course, teachers, and members of an organisation while its
// access lasts. Anyone else who is signed in gets its free lesson only. Everyone else is sent to the lesson pages, which check with the server, offer
// signing in or the course, and bring people who may use the simulator back to the same address.
// Teaching mode is only for accounts on the teacher list; anyone else gets the teachers' login page.
// It is a screen lock, not protection: the files themselves are public.
import { SUPABASE_URL, SETUP_KEY, TEACHER_KEY, SIMULATOR_KEY, ORG_KEY, FREE_LESSON } from './config.js';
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
const access = localStorage.getItem(SIMULATOR_KEY);
const org = JSON.parse(localStorage.getItem(ORG_KEY));
const paidLesson = /^c\d\d$/.test(query.get('class')) && query.get('class') !== FREE_LESSON;
const open = !(org && Date.now() > org.until) && (access === '1' || (access === 'practice' && !paidLesson));
// A shared circuit in the address would replace the lesson, so it needs the whole simulator.
const freeLesson = query.get('class') === FREE_LESSON && !location.hash.startsWith('#p=');
/** The free lesson without the course: only some parts, and no other circuits (main.js). */
export const trial = Boolean(SESSION_KEY) && !teacherHere && !['1', 'practice'].includes(access);
/** Members of an organisation share computers, so their circuits are kept under their login ID. */
export const own = (key) => (org && !teacherHere ? `${key}@${org.login}` : key);
/** The page that opens this simulator address for people who may use it, and shows the course to others. */
export const simulatorPage = (address) => `/learn.html#/simulator?${encodeURIComponent(address)}`;
/** True while this page is being left for another: nothing is opened or saved here any more. */
export let leaving = false;
if (moved) {
  // on its way to teach.makershop.in
} else if (SESSION_KEY && query.has('teach') && !teacherHere) location.replace('/teach/');
else if (SESSION_KEY && !teacherHere && !(signedIn && localStorage.getItem(SETUP_KEY) && mark && access && (open || freeLesson))) {
  leaving = true;
  document.documentElement.hidden = true; // not usable while a slow connection loads the next page
  const here = `/${location.search || '?practice'}${location.hash}`;
  if (freeLesson) sessionStorage.setItem('after-login', here);
  // A '0' may be old (bought on another device), so the lesson pages ask the server again.
  location.replace(!freeLesson ? simulatorPage(here) : signedIn ? '/learn.html#/welcome' : '/learn.html#/signin');
}
