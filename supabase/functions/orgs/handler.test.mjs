// node supabase/functions/orgs/handler.test.mjs
import assert from 'node:assert/strict';
import { handler, newPassword, emailOf } from './handler.js';

const orgs = {};
const users = {}; // id: { email, password }
let logins = [];
let refuseRow = ''; // a login whose row cannot be saved
const store = {
  userFrom: async (t) => (t === 'boss' || t === 'ann' ? { id: t } : null),
  isAdmin: async (id) => id === 'boss',
  addOrg: async (o) => !orgs[o.code] && Boolean((orgs[o.code] = o)),
  lastLogin: async (code) => (orgs[code] ? (logins.filter((l) => l.org === code).map((l) => l.login).sort().at(-1) ?? '') : null),
  addUser: async (email, password) => {
    if (Object.values(users).some((u) => u.email === email)) throw new Error('already registered');
    const id = `u${Object.keys(users).length + 1}`;
    users[id] = { email, password };
    return id;
  },
  removeUser: async (id) => delete users[id],
  addLogin: async (row) => {
    if (row.login === refuseRow) throw new Error('no row');
    logins.push(row);
  },
  findLogins: async (list) => logins.filter((l) => list.includes(l.login)),
  setPassword: async (id, password) => (users[id].password = password),
};
const run = handler(store);
const call = async (body, who = 'boss') => {
  const res = await run(new Request('http://x', { method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return [res.status, await res.json()];
};
const school = { action: 'create', code: 'GHSS', name: ' Govt School ', course: false, starts: '2026-12-26', ends: '2027-12-25' };

// Only admins.
assert.equal((await call(school, null))[0], 401);
assert.equal((await call(school, 'ann'))[0], 403);
assert.deepEqual(orgs, {});
assert.equal((await run(new Request('http://x', { method: 'OPTIONS' }))).status, 200);

// Only sensible requests.
for (const bad of ['nonsense', {}, { action: 'constructor' }, { ...school, code: 'g' }, { ...school, code: '1AB' }, { ...school, code: undefined }, { ...school, name: ' ' }, { ...school, ends: '2026-12-25' }, { ...school, ends: '2027-02-30' }]) assert.equal((await call(bad))[0], 400, JSON.stringify(bad));

assert.deepEqual(await call(school), [200, { code: 'GHSS' }]);
assert.deepEqual(orgs.GHSS, { code: 'GHSS', name: 'Govt School', course: false, starts_on: '2026-12-26', ends_on: '2027-12-25' });
assert.equal((await call(school))[0], 409);

// Logins are numbered on from the last one.
const [, first] = await call({ action: 'logins', code: 'GHSS', count: 25 });
assert.equal(first.made.length, 25);
assert.deepEqual([first.made[0].login, first.made[24].login], ['GHSS-001', 'GHSS-025']);
for (const { login, password } of first.made) {
  const { user_id } = logins.find((l) => l.login === login);
  assert.deepEqual(users[user_id], { email: emailOf(login), password });
}
assert.deepEqual((await call({ action: 'logins', code: 'GHSS', count: 2 }))[1].made.map((m) => m.login), ['GHSS-026', 'GHSS-027']);
for (const count of [0, 26, 1.5, '3']) assert.equal((await call({ action: 'logins', code: 'GHSS', count }))[0], 400);
assert.equal((await call({ action: 'logins', code: 'NONE', count: 1 }))[0], 404);

// One that fails leaves no half-made account, and the others are still answered.
refuseRow = 'GHSS-029';
const [, some] = await call({ action: 'logins', code: 'GHSS', count: 3 });
assert.deepEqual(some.made.map((m) => m.login), ['GHSS-028', 'GHSS-030']);
assert.ok(!Object.values(users).some((u) => u.email === emailOf('GHSS-029')));

// New passwords, for logins that exist.
const before = users[logins[0].user_id].password;
const [, fresh] = await call({ action: 'reset', logins: ['GHSS-001', 'NOPE-001'] });
assert.equal(fresh.made.length, 1);
assert.notEqual(fresh.made[0].password, before);
assert.equal(users[logins[0].user_id].password, fresh.made[0].password);
assert.equal((await call({ action: 'reset', logins: [] }))[0], 400);

// 999 is the last number.
logins.push({ login: 'GHSS-998', user_id: 'x', org: 'GHSS' });
assert.equal((await call({ action: 'logins', code: 'GHSS', count: 2 }))[0], 400);

// Passwords: the agreed shape, with letters and digits, and none twice.
const many = Array.from({ length: 5000 }, newPassword);
for (const p of many) assert.match(p, /^(?=.*\d.*\d)(?=.*[a-z].*[a-z])[b-df-hj-km-np-tv-xz2-9]{4}-[b-df-hj-km-np-tv-xz2-9]{4}$/);
assert.equal(new Set(many).size, many.length);

console.log('organisations ok');
