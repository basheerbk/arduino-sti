// Makes organisations and their logins, for the admin page. Only this can: making an account and
// setting a password need the service key. Passwords are answered once and kept only scrambled.
// Plain JS with everything it needs handed in, so handler.test.mjs can run it.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const refuse = (status, message) => Object.assign(new Error(message), { status });

export const AT_ONCE = 25; // logins in one request; the page asks again for more
const MOST = 999; // the number in an ID has three digits

export const emailOf = (login) => `${login.toLowerCase()}@org.makershop.in`;

// Easy to read and type: no letters that look like a digit, and no vowels, so no words come out.
const LETTERS = 'bcdfghjkmnpqrstvwxz';
const SIGNS = `${LETTERS}23456789`;
function pick() {
  for (;;) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0];
    if (n < 256 - (256 % SIGNS.length)) return SIGNS[n % SIGNS.length]; // every sign equally likely
  }
}
/** Such as 'k7mq-3xpt', always with letters and digits. */
export function newPassword() {
  for (;;) {
    const s = Array.from({ length: 8 }, pick).join('');
    const letters = [...s].filter((c) => LETTERS.includes(c)).length;
    if (letters >= 2 && letters <= 6) return `${s.slice(0, 4)}-${s.slice(4)}`;
  }
}

const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

/** Runs `job` on each item, five at a time, and answers what worked. */
async function each(items, job) {
  const done = [];
  const left = [...items];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (left.length) {
        const item = left.shift();
        try {
          done.push(await job(item));
        } catch (e) {
          console.error(item, e?.message ?? e);
        }
      }
    }),
  );
  return done.sort((a, b) => a.login.localeCompare(b.login));
}

const actions = {
  /** A new organisation, without logins yet. */
  async create(store, { code, name, course, starts, ends }) {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw refuse(400, 'Give the organisation a name of up to 80 letters.');
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(code)) throw refuse(400, 'The short code is 2 to 10 capital letters or digits, starting with a letter.');
    if (!isDay(starts) || !isDay(ends) || ends < starts) throw refuse(400, 'The end date must be after the start date.');
    if (!(await store.addOrg({ code, name: name.trim(), course: course === true, starts_on: starts, ends_on: ends }))) throw refuse(409, `The short code ${code} is already used.`);
    return { code };
  },

  /** The next logins of an organisation, with their passwords. */
  async logins(store, { code, count }) {
    if (!Number.isInteger(count) || count < 1 || count > AT_ONCE) throw refuse(400, `Ask for 1 to ${AT_ONCE} logins at a time.`);
    const last = await store.lastLogin(String(code));
    if (last === null) throw refuse(404, 'No such organisation.');
    const from = last ? Number(last.slice(-3)) : 0;
    if (from + count > MOST) throw refuse(400, `An organisation can have up to ${MOST} logins.`);
    const wanted = Array.from({ length: count }, (_, i) => `${code}-${String(from + 1 + i).padStart(3, '0')}`);
    const made = await each(wanted, async (login) => {
      const password = newPassword();
      const id = await store.addUser(emailOf(login), password);
      try {
        await store.addLogin({ login, user_id: id, org: code });
      } catch (e) {
        await store.removeUser(id); // an account without its organisation would open nothing
        throw e;
      }
      return { login, password };
    });
    return { made };
  },

  /** New passwords. The old ones stop working and every device using them is signed out. */
  async reset(store, { logins }) {
    if (!Array.isArray(logins) || !logins.length || logins.length > AT_ONCE) throw refuse(400, `Ask for 1 to ${AT_ONCE} logins at a time.`);
    const made = await each(await store.findLogins(logins.map(String)), async ({ login, user_id }) => {
      const password = newPassword();
      await store.setPassword(user_id, password);
      return { login, password };
    });
    return { made };
  },
};

export const handler = (store) => async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const user = await store.userFrom((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (!user) throw refuse(401, 'Sign in first.');
    if (!(await store.isAdmin(user.id))) throw refuse(403, 'Not an admin.');
    const body = await req.json().catch(() => null);
    if (!body || !Object.hasOwn(actions, body.action)) throw refuse(400, 'Unknown request.');
    return reply(200, await actions[body.action](store, body));
  } catch (e) {
    if (!e.status) console.error(e);
    return reply(e.status ?? 500, { error: e.status ? e.message : 'Something went wrong. Try again.' });
  }
};
