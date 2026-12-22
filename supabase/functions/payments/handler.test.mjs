// node supabase/functions/payments/handler.test.mjs
import assert from 'node:assert/strict';
import { handler, hmac } from './handler.js';

const vars = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w' };
const courses = [
  { id: 'arduino', title: 'Arduino', price_inr: 499, was_inr: null, status: 'live' },
  { id: 'esp32', title: 'ESP32', price_inr: 799, was_inr: 999, price_note: 'incl. GST', status: 'live' },
  { id: 'free', title: 'Free one', price_inr: 0, was_inr: null, status: 'live' },
  { id: 'later', title: 'Later', price_inr: 299, was_inr: null, status: 'soon' },
  { id: 'secret', title: 'Hidden', price_inr: 9, was_inr: null, status: 'hidden' },
];
const orders = {};
const store = {
  userFrom: async (t) => (t === 'ann' || t === 'bob' ? { id: t } : null),
  courses: async () => courses,
  paid: async (id, course) => Object.values(orders).some((o) => o.user_id === id && o.course_id === course && o.status === 'paid'),
  unpaid: async (id, course) => Object.values(orders).filter((o) => o.user_id === id && o.course_id === course && o.status === 'created').reverse(),
  add: async (o) => (orders[o.order_id] = { ...o, status: 'created' }),
  find: async (id) => orders[id] ?? null,
  markPaid: async (id, p) => Object.assign(orders[id], { status: 'paid', payment_id: p }),
};
let n = 0;
let state = 'authorized';
const made = {}; // payments Razorpay holds for an order: { order_1: [payment] }
let down = 0; // the status Razorpay answers with when it refuses
const fetch = async (url, o) => {
  const body = o.body && JSON.parse(o.body);
  if (url.endsWith('/orders')) return Response.json({ id: `order_${++n}`, amount: body.amount });
  const of = url.match(/orders\/(\w+)\/payments$/)?.[1];
  if (of) return down ? new Response('{}', { status: down }) : Response.json({ items: made[of] ?? [] });
  const cap = url.match(/payments\/(late_\w+)\/capture$/)?.[1];
  if (cap) return Response.json({ ...Object.values(made).flat().find((p) => p.id === cap), status: 'captured' });
  if (url.endsWith('/capture')) state = 'captured';
  return Response.json({ id: url.match(/payments\/(\w+)/)[1], status: state, order_id: `order_${n}`, amount: orders[`order_${n}`]?.amount });
};
const run = handler({ env: (k) => vars[k], store, fetch });
const call = async (body, who, headers = {}) => {
  const res = await run(new Request('http://x', { method: 'POST', headers: { ...(who && { authorization: `Bearer ${who}` }), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return [res.status, await res.json()];
};

// What the pages see: every shown course with its price; hidden ones are left out.
const info = (await call({ action: 'info' }))[1];
assert.equal(info.on, true);
assert.equal(info.test, true);
assert.equal(info.rupees, 499, 'older pages still get the Arduino price');
assert.deepEqual(info.courses.map((c) => [c.id, c.rupees, c.was, c.note, c.status]), [['arduino', 499, null, null, 'live'], ['esp32', 799, 999, 'incl. GST', 'live'], ['free', 0, null, null, 'live'], ['later', 0, null, null, 'soon']]);

assert.equal((await call({ action: 'order' }))[0], 401);
assert.equal((await call({ action: 'order', amount: 1 }, 'ann'))[1].amount, 49900, 'no course given means Arduino; the browser cannot choose the price');
assert.equal(orders.order_1.course_id, 'arduino');
const good = { action: 'verify', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: await hmac('s', 'order_1|pay_1') };
assert.equal((await call({ ...good, razorpay_signature: 'f'.repeat(64) }, 'ann'))[0], 400);
assert.equal((await call(good, 'bob'))[0], 404, "cannot claim another person's order");
assert.equal(orders.order_1.status, 'created');
assert.deepEqual((await call(good, 'ann'))[1], { paid: true, orderId: 'order_1', paymentId: 'pay_1', amount: 49900 }, 'the buyer gets a receipt');
assert.equal(orders.order_1.status, 'paid');
assert.deepEqual((await call({ action: 'order', course: 'arduino' }, 'ann'))[1], { paid: true }, 'no second charge for the same course');

// Another course is bought on its own, at its own price.
const esp = (await call({ action: 'order', course: 'esp32' }, 'ann'))[1];
assert.equal(esp.amount, 79900);
assert.equal(orders[esp.orderId].course_id, 'esp32');
assert.equal((await call({ action: 'order', course: 'free' }, 'ann'))[0], 400, 'a free course is not sold');
assert.equal((await call({ action: 'order', course: 'later' }, 'ann'))[0], 404, 'a coming-soon course is not sold');
assert.equal((await call({ action: 'order', course: 'secret' }, 'ann'))[0], 404, 'a hidden course is not sold');
assert.equal((await call({ action: 'order', course: 'nope' }, 'ann'))[0], 404);

await call({ action: 'order' }, 'bob');
const bobOrder = `order_${n}`;
const hook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: bobOrder, status: 'captured', amount: 49900 } } } });
assert.equal((await call(hook, null, { 'x-razorpay-signature': 'no' }))[0], 401);
assert.equal(orders[bobOrder].status, 'created');
await call(hook, null, { 'x-razorpay-signature': await hmac('w', hook) });
assert.equal(orders[bobOrder].status, 'paid');

// Never charged twice: a second try opens the same order again.
for (const o of Object.values(orders)) if (o.user_id === 'bob') delete orders[o.order_id];
const first = (await call({ action: 'order' }, 'bob'))[1].orderId;
assert.equal((await call({ action: 'order' }, 'bob'))[1].orderId, first, 'the same order, which can be paid only once');
made[first] = [{ id: 'fail_1', order_id: first, status: 'failed', amount: 49900 }];
assert.equal((await call({ action: 'order' }, 'bob'))[1].orderId, first, 'after a failed try too');
// A price change needs a new order, and an old order from other keys is passed over.
courses[0].price_inr = 599;
const second = (await call({ action: 'order' }, 'bob'))[1];
assert.notEqual(second.orderId, first);
assert.equal(second.amount, 59900);
courses[0].price_inr = 499;
down = 400;
assert.equal((await call({ action: 'order' }, 'bob'))[0], 200);
down = 502;
assert.equal((await call({ action: 'order' }, 'bob'))[0], 500, 'if Razorpay cannot say, no new payment is opened');
down = 0;
// Paid, but the browser never told us: found and confirmed on the next try, without a charge.
made[first].push({ id: 'late_1', order_id: first, status: 'authorized', amount: 49900 });
assert.deepEqual((await call({ action: 'order' }, 'bob'))[1], { paid: true, orderId: first, paymentId: 'late_1', amount: 49900 });
assert.equal(orders[first].status, 'paid');

// Without keys: nothing is sold and every course shows as free.
const off = handler({ env: () => undefined, store, fetch });
const offInfo = await (await off(new Request('http://x', { method: 'POST', body: '{"action":"info"}' }))).json();
assert.equal(offInfo.on, false);
assert.equal(offInfo.rupees, 0);
assert.ok(offInfo.courses.every((c) => c.rupees === 0));
console.log('payments ok');
