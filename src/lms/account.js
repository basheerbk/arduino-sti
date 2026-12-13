// Google sign-in and saved progress, through Supabase (config.js).
import { SUPABASE_URL, SUPABASE_KEY, NOTICE_VERSION, SETUP_KEY } from './config.js';
import { merge, toRows } from './sync.js';

/** True only once the project says Google sign-in is on, so a half-finished setup locks nothing. */
export let enabled = false;
/** `ready` is true once a name, age group and the current privacy notice are on record. */
export const account = { user: null, childName: '', ageGroup: '', ready: false, teacher: false };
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
  const { data } = await db.auth.getSession();
  account.user = data.session?.user ?? null;
  if (!account.user) {
    localStorage.removeItem(SETUP_KEY);
    return onData([]);
  }
  const id = account.user.id;
  const [rows, profile, teacher] = await Promise.all([
    db.from('progress').select('*').eq('user_id', id).then(check),
    db.from('profiles').select('child_name, age_group, notice_version').eq('user_id', id).maybeSingle().then(check),
    db.from('teachers').select('user_id').eq('user_id', id).maybeSingle().then(check),
  ]);
  account.childName = profile?.child_name ?? '';
  account.ageGroup = profile?.age_group ?? '';
  account.teacher = Boolean(teacher);
  markReady(profile?.notice_version === NOTICE_VERSION && Boolean(profile.age_group));
  onData(rows);
}

export const signIn = () =>
  db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/learn.html` } });

/** Signs out and forgets the progress on this computer, so the next person starts clean.
    If the latest progress cannot be saved, nothing is deleted unless the person says so. */
export async function signOut(key) {
  if (!(await flush()) && !confirm('Your latest progress could not be saved. Check your internet connection.\n\nSign out anyway and lose it?')) return;
  await db.auth.signOut();
  localStorage.removeItem(key);
  localStorage.removeItem(SETUP_KEY);
  location.reload();
}

function markReady(ready) {
  account.ready = ready;
  if (ready) localStorage.setItem(SETUP_KEY, '1');
  else localStorage.removeItem(SETUP_KEY);
}

/** Saves the setup screen's answers. The database stamps the time the notice was accepted. */
export async function saveSetup({ name, ageGroup, guardianOk }) {
  check(
    await db.from('profiles').upsert({
      user_id: account.user.id,
      child_name: name,
      age_group: ageGroup,
      guardian_ok: guardianOk,
      notice_version: NOTICE_VERSION,
      updated_at: new Date().toISOString(),
    }),
  );
  account.childName = name;
  account.ageGroup = ageGroup;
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

export { merge };
