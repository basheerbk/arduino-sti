// Google sign-in and saved progress, through Supabase (config.js).
import { SUPABASE_URL, SUPABASE_KEY, SETUP_KEY, TEACHER_KEY, SIMULATOR_KEY, ORG_KEY, ORG_MAIL } from './config.js';
import { merge, toRows } from './sync.js';
import { NOTICE } from './about.js';
import { forget } from './top-bar.js';

/** True only once the project says Google sign-in is on, so a half-finished setup locks nothing. */
export let enabled = false;
/** `ready` is true once a first name is on record. `org` is the open access of a member of an organisation:
    { login, name, course, starts_on, ends_on }. `closed` is the same with the `state` that signed them out. */
export const account = { user: null, childName: '', about: {}, ready: false, teacher: false, paid: false, owned: new Set(), org: null, closed: null };
/** What the payment server says. Off until it has its keys and a price, and then nothing is locked.
    `courses` is every shown course with its price in rupees (0 = free). `asked` is true once it answered. */
export const payments = { asked: false, on: false, rupees: 0, test: false, courses: [] };
/** The course these lesson pages belong to. */
export const COURSE = 'arduino';
/** A course's price in rupees, or 0 when it is free or payments are off. */
export const price = (id = COURSE) => (payments.on ? payments.courses.find((c) => c.id === id)?.rupees ?? 0 : 0);
/** The earlier price, shown struck out, or null. */
export const was = (id = COURSE) => (payments.on ? payments.courses.find((c) => c.id === id)?.was ?? null : null);
/** What is written beside the price, such as 'incl. GST', or null. */
export const priceNote = (id = COURSE) => (payments.on ? payments.courses.find((c) => c.id === id)?.note ?? null : null);
/** Whether this person may use the whole simulator: bought the course, a teacher, a member of an
    organisation, or the course is free. Null when it is not known, because the payment server did not answer. */
export const simulator = () => account.paid || account.teacher || Boolean(account.org) || (payments.asked ? price() === 0 : null);
/** Whether every lesson is open to them, not only the free one. For a login ID the organisation decides. */
export const lessonsOpen = () => (account.org ? account.org.course : account.paid || account.teacher || price() === 0);
/** Leaves the answer on this device for gate.js. Not known counts as no: the lesson pages then ask again. */
function markSimulator() {
  localStorage.setItem(SIMULATOR_KEY, !simulator() ? '0' : lessonsOpen() ? '1' : 'practice');
  // An organisation's access can end, or move to another device, so it is asked again every hour.
  if (account.org) localStorage.setItem(ORG_KEY, JSON.stringify({ login: account.org.login, until: Date.now() + 3600000 }));
  else localStorage.removeItem(ORG_KEY);
}
/** The login ID last used on this device, { login }, until someone logs out or uses Google. */
export const orgHere = () => JSON.parse(localStorage.getItem(ORG_KEY));
/** Forgets what gate.js reads about the person who was signed in. */
const forgetMarks = () => [SETUP_KEY, TEACHER_KEY, SIMULATOR_KEY].forEach((k) => localStorage.removeItem(k));
let db = null;

const check = ({ data, error }) => {
  if (error) throw error;
  return data;
};

/** Loads the signed-in family's records. `onData(rows)` is called once they are here. */
export async function start(onData) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  const settings = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } }).then((r) => r.json());
  if (!settings.external?.google) return;
  enabled = true;
  const { createClient } = await import('@supabase/supabase-js');
  // PKCE returns the sign-in code in the query string, leaving the #/lesson address alone.
  db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
  const info = await pay({ action: 'info' }).catch(() => null);
  if (info) Object.assign(payments, info, { asked: true });
  const { data } = await db.auth.getSession();
  account.user = data.session?.user ?? null;
  if (account.user?.email?.endsWith(ORG_MAIL)) {
    const org = await myOrg();
    if (org.state === 'open') account.org = org;
    else await endOrg(org);
  } else if (!account.user && orgHere()) account.closed = { state: 'elsewhere' };
  if (!account.user) {
    forgetMarks();
    forget();
    return onData([]);
  }
  const id = account.user.id;
  const [rows, profile, teacher, bought] = await Promise.all([
    db.from('progress').select('*').eq('user_id', id).then(check),
    db.from('profiles').select('child_name, learner_type, age, institution, guardian_ok').eq('user_id', id).maybeSingle().then(check),
    db.from('teachers').select('user_id').eq('user_id', id).maybeSingle().then(check),
    db.from('purchases').select('course_id').eq('user_id', id).eq('status', 'paid').then(check),
  ]);
  account.owned = new Set(bought.map((b) => b.course_id));
  account.paid = account.owned.has(COURSE);
  account.childName = profile?.child_name ?? '';
  account.about = { type: profile?.learner_type ?? '', age: profile?.age ?? null, institution: profile?.institution ?? '', guardian: Boolean(profile?.guardian_ok) };
  account.teacher = Boolean(teacher);
  localStorage.setItem(TEACHER_KEY, teacher ? '1' : '0');
  markSimulator();
  // Set up means all the required answers are in. Accounts made before the "about you" questions
  // see the setup screen once more, with their name already filled in. Members only give a name.
  markReady(Boolean(profile?.child_name && (account.org || (profile.learner_type && profile.age))));
  onData(rows);
}

/** Asks the payment function (supabase/functions/payments). */
async function pay(body) {
  const { data, error } = await db.functions.invoke('payments', { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error ?? error.message);
  return data;
}

const loadCheckout = () =>
  new Promise((done, fail) => {
    if (window.Razorpay) return done();
    const script = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: done });
    script.onerror = () => fail(new Error('Could not open Razorpay. Check your connection.'));
    document.head.append(script);
  });

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let unconfirmed = null; // Razorpay's answer for a payment our server has not confirmed yet

/** Asks the server to confirm a payment, a few times in case the connection just dropped. */
async function confirmPaid() {
  for (let i = 1; ; i++) {
    try {
      const receipt = await pay({ action: 'verify', ...unconfirmed });
      unconfirmed = null;
      return receipt;
    } catch (e) {
      if (i === 3) throw Object.assign(e, { unconfirmed: true });
      await wait(1500);
    }
  }
}

/** Opens Razorpay for one course. Resolves to the receipt { orderId, paymentId, amount } once the server
    has confirmed the money (no paymentId if it was already bought), or null if closed unpaid.
    An error with `unconfirmed` means the money went but is not confirmed: calling again only checks.
    `onChecking` is called when the paying is over and the checking starts. */
export async function buy(name, onChecking, course = COURSE) {
  let receipt;
  if (unconfirmed) {
    onChecking?.();
    receipt = await confirmPaid();
  } else receipt = await checkout(name, onChecking, course);
  if (!receipt) return null;
  account.owned.add(course);
  if (course === COURSE) account.paid = true;
  markSimulator();
  return receipt;
}

async function checkout(name, onChecking, course) {
  const order = await pay({ action: 'order', course });
  if (order.paid) return order;
  await loadCheckout();
  unconfirmed = await new Promise((done) => {
    new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: 'INR',
      name,
      description: order.title ?? 'Full course',
      prefill: { name: account.childName, email: account.user.email },
      handler: done,
      modal: { ondismiss: () => done(null) },
    }).open();
  });
  if (!unconfirmed) return null;
  onChecking?.();
  // The order's own details fill in for an older server that answers only { paid: true }.
  const paymentId = unconfirmed.razorpay_payment_id;
  return { orderId: order.orderId, amount: order.amount, paymentId, ...(await confirmPaid()) };
}

export const signIn = () => {
  localStorage.removeItem(ORG_KEY); // no longer a login ID's device
  return db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/learn.html` } });
};

/** What the signed-in login ID gives, with its `state` (supabase/orgs.sql). */
const myOrg = async () => check(await db.rpc('my_org'))[0] ?? { state: 'off' };
/** Signs a login ID out on this device because it opens nothing now. Its progress stays, here and on the server. */
async function endOrg(org) {
  await db.auth.signOut({ scope: 'local' });
  account.user = null;
  account.closed = org;
}

/** Signs in with a login ID and password as typed: capitals, spaces and dashes do not matter. Resolves to
    what it gives; if its `state` is not 'open' the person is signed out again. A whole class signing in
    from one school shares one internet address, so when Supabase says "too many" it waits (`onWait`) and tries again. */
export async function orgSignIn(id, word, key, onWait) {
  const [, code, number] = /^([A-Z][A-Z0-9]{1,9})(\d{3})$/.exec(id.toUpperCase().replace(/[^A-Z0-9]/g, '')) ?? [];
  if (!code) throw Object.assign(new Error('Not a login ID'), { code: 'invalid_credentials' });
  const login = `${code}-${number}`;
  const password = word.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^(.{4})(.{4})$/, '$1-$2');
  // Supabase lets about 30 in at once, then one every 2 seconds, so 100 people need a little over 2 minutes.
  for (const giveUp = Date.now() + 240000; ; ) {
    const { error } = await db.auth.signInWithPassword({ email: login.toLowerCase() + ORG_MAIL, password });
    if (!error) break;
    if (error.status !== 429 || Date.now() > giveUp) throw error;
    onWait();
    await wait(4000 + Math.random() * 8000); // not all at the same moment again
  }
  const org = await myOrg();
  if (org.state !== 'open') {
    await endOrg(org);
    return org;
  }
  await db.auth.signOut({ scope: 'others' }); // one device at a time
  if (orgHere()?.login !== login) localStorage.removeItem(key); // someone else's progress on a shared computer
  return org;
}

/** Teachers sign in with the email and password their account was given in Supabase.
    Resolves false, and signs out again, if the account is not on the teacher list. */
export async function teacherSignIn(email, password) {
  const { user } = check(await db.auth.signInWithPassword({ email, password }));
  if (check(await db.from('teachers').select('user_id').eq('user_id', user.id).maybeSingle())) return true;
  await db.auth.signOut({ scope: 'local' });
  return false;
}

/** Teachers can also use Google. Google sends them back to the teachers' page, and start() checks
    the teacher list there, as for a password login (teach-page.js signs out anyone not on it). */
export const teacherGoogle = () =>
  db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/teach/` } });

/** Ends the sign-in on this device only, without touching progress (for an account that is not a teacher). */
export async function leave() {
  await db.auth.signOut({ scope: 'local' });
  account.user = null;
  forgetMarks();
}

/** Signs out and forgets the progress on this computer, so the next person starts clean.
    If the latest progress cannot be saved, nothing is deleted unless the person says so: then it
    resolves false and stays signed in. Afterwards it reloads, or opens `to` if given. */
export async function signOut(key, to) {
  if (!(await flush()) && !confirm('Your latest progress could not be saved. Check your internet connection.\n\nSign out anyway and lose it?')) return false;
  await db.auth.signOut();
  localStorage.removeItem(db.auth.storageKey); // without internet Supabase would keep it here
  forget();
  localStorage.removeItem(key);
  localStorage.removeItem(ORG_KEY);
  forgetMarks();
  if (to) location.replace(to);
  else location.reload();
  return true;
}

function markReady(ready) {
  account.ready = ready;
  if (ready) localStorage.setItem(SETUP_KEY, '1');
  else localStorage.removeItem(SETUP_KEY);
}

/** Saves the setup screen: the first name and the "about you" answers (institution may be empty).
    Members of an organisation give only the name. */
export async function saveSetup({ name, type = null, age = null, institution = '', guardian = false }) {
  check(
    await db.from('profiles').upsert({
      user_id: account.user.id,
      child_name: name,
      learner_type: type,
      age,
      institution: institution || null,
      guardian_ok: guardian,
      notice_version: NOTICE,
      updated_at: new Date().toISOString(),
    }),
  );
  account.childName = name;
  account.about = { type, age, institution, guardian };
  markReady(true);
}

let timer = null;
let pending = null;
let saving = Promise.resolve(true);
/** Called on every change; sends at most one save every two seconds. */
export function push(progress) {
  if (!account.user) return;
  pending = progress;
  timer ??= setTimeout(flush, 2000);
}
/** Sends what is waiting. Resolves to false if it did not reach the database; it is then tried again. */
function flush() {
  clearTimeout(timer);
  timer = null;
  // One save at a time, so sign-out also waits for one already on its way.
  saving = saving.then(async () => {
    const sending = pending;
    if (!sending) return true;
    pending = null;
    try {
      const rows = toRows(sending, account.user.id);
      if (rows.length) check(await db.from('progress').upsert(rows));
      return true;
    } catch (e) {
      console.warn('Progress not saved:', e.message);
      pending ??= sending;
      timer ??= setTimeout(flush, 15000);
      return false;
    }
  });
  return saving;
}
addEventListener('online', flush);
addEventListener('pagehide', flush);

/** Every family's records, for teachers. The database returns nothing extra to anyone else. */
export async function everyone() {
  const [profiles, rows] = await Promise.all([
    db.from('profiles').select('user_id, child_name').order('child_name').then(check),
    db.from('progress').select('user_id, lesson_id, done').eq('done', true).then(check),
  ]);
  return profiles.map((p) => ({ name: p.child_name, done: rows.filter((r) => r.user_id === p.user_id).map((r) => r.lesson_id) }));
}

/** Sends a message from the profile page. Only the site owner can read it, in Supabase. */
export async function sendFeedback(message) {
  check(await db.from('feedback').insert({ message }));
}

/** Deletes this learner's account with its profile, progress and feedback, then starts clean here.
    Saving is stopped first, so nothing is written back after the account is gone. */
export async function deleteAccount(key) {
  clearTimeout(timer);
  timer = null;
  pending = null;
  check(await db.rpc('delete_my_account'));
  // The account is gone, so the sign-out call may be refused: clear the saved sign-in here either way.
  await db.auth.signOut({ scope: 'local' }).catch(() => {});
  for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k);
  forget();
  localStorage.removeItem(key);
  forgetMarks();
}

export { merge };
