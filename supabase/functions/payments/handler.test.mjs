// node supabase/functions/payments/handler.test.mjs
import assert from 'node:assert/strict';
import { handler, hmac } from './handler.js';

const vars = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 's', COURSE_PRICE_INR: '499', RAZORPAY_WEBHOOK_SECRET: 'w' };
const orders = {};
const store = {
  userFrom: async (t) => (t === 'ann' || t === 'bob' ? { id: t } : null),
  paid: async (id) => Object.values(orders).some((o) => o.user_id === id && o.status === 'paid'),
  add: async (o) => (orders[o.order_id] = { ...o, status: 'created' }),
  find: async (id) => orders[id] ?? null,
  markPaid: async (id, p) => Object.assign(orders[id], { status: 'paid', payment_id: p }),
};
let n = 0;
let state = 'authorized';
const fetch = async (url, o) => {
  const body = o.body && JSON.parse(o.body);
  if (url.endsWith('/orders')) return Response.json({ id: `order_${++n}`, amount: body.amount });
  if (url.endsWith('/capture')) state = 'captured';
  return Response.json({ status: state, order_id: `order_${n}`, amount: 49900 });
};
const run = handler({ env: (k) => vars[k], store, fetch });
const call = async (body, who, headers = {}) => {
  const res = await run(new Request('http://x', { method: 'POST', headers: { ...(who && { authorization: `Bearer ${who}` }), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return [res.status, await res.json()];
};

assert.deepEqual((await call({ action: 'info' }))[1], { on: true, rupees: 499, test: true });
assert.equal((await call({ action: 'order' }))[0], 401);
assert.equal((await call({ action: 'order', amount: 1 }, 'ann'))[1].amount, 49900, 'browser cannot choose the price');
const good = { action: 'verify', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: await hmac('s', 'order_1|pay_1') };
assert.equal((await call({ ...good, razorpay_signature: 'f'.repeat(64) }, 'ann'))[0], 400);
assert.equal((await call(good, 'bob'))[0], 404, "cannot claim another person's order");
assert.equal(orders.order_1.status, 'created');
assert.deepEqual((await call(good, 'ann'))[1], { paid: true });
assert.equal(orders.order_1.status, 'paid');
assert.deepEqual((await call({ action: 'order' }, 'ann'))[1], { paid: true }, 'no second charge');

await call({ action: 'order' }, 'bob');
const hook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: 'order_2', status: 'captured', amount: 49900 } } } });
assert.equal((await call(hook, null, { 'x-razorpay-signature': 'no' }))[0], 401);
assert.equal(orders.order_2.status, 'created');
await call(hook, null, { 'x-razorpay-signature': await hmac('w', hook) });
assert.equal(orders.order_2.status, 'paid');

const off = handler({ env: () => undefined, store, fetch });
assert.deepEqual(await (await off(new Request('http://x', { method: 'POST', body: '{"action":"info"}' }))).json(), { on: false, rupees: 0, test: false });
console.log('payments ok');
