// Razorpay payments. The browser never decides that something was paid: this does, after checking
// Razorpay's signature. Kept free of Deno imports so it can be tested with Node (handler.test.mjs).
//
// Secrets (Supabase > Edge Functions > Secrets):
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   test keys start rzp_test_
//   RAZORPAY_WEBHOOK_SECRET                 optional but wanted: unlocks buyers whose browser closed
// Prices are in the courses table (price_inr, whole rupees; 0 is free). Until both keys are set,
// payments are off and nothing is locked.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export async function hmac(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => {
  if (typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/**
 * `store`: userFrom(token), courses(), paid(userId, courseId), unpaid(userId, courseId) (newest first),
 * add(order), find(orderId),
 * markPaid(orderId, paymentId). A course is { id, title, price_inr, was_inr, price_note, status }.
 */
export function handler({ env, store, fetch }) {
  const keyId = env('RAZORPAY_KEY_ID');
  const secret = env('RAZORPAY_KEY_SECRET');
  const keys = Boolean(keyId && secret);
  const FIRST = 'arduino'; // the course of pages made before there were several

  const razorpay = async (path, body) => {
    const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) throw Object.assign(new Error(`Razorpay answered ${res.status}`), { status: res.status });
    return res.json();
  };

  /** The payment if its money has been taken for this order (taking it now if it is only approved), else null. */
  async function settle(payment, order) {
    if (payment.order_id !== order.order_id || payment.amount !== order.amount) return null;
    if (payment.status === 'authorized') payment = await razorpay(`payments/${payment.id}/capture`, { amount: order.amount, currency: 'INR' });
    if (payment.status !== 'captured') return null;
    await store.markPaid(order.order_id, payment.id);
    return payment;
  }
  const receipt = (order, paymentId) => ({ paid: true, orderId: order.order_id, paymentId, amount: order.amount });

  /**
   * An earlier checkout for the same course. If it was paid but never confirmed here (the connection
   * dropped), it is confirmed now. Otherwise it is opened again: Razorpay lets an order be paid only
   * once, so two tabs or two tries cannot charge twice.
   */
  async function earlier(userId, course) {
    let open = null;
    for (const order of await store.unpaid(userId, course.id)) {
      let items;
      try {
        ({ items } = await razorpay(`orders/${order.order_id}/payments`));
      } catch (e) {
        if (e.status === 400 || e.status === 404) continue; // made with other keys, such as test ones
        throw e;
      }
      for (const payment of items ?? []) {
        if (!['authorized', 'captured'].includes(payment.status)) continue;
        const done = await settle(payment, order);
        if (done) return { paid: receipt(order, done.id) };
      }
      if (!open && order.amount === course.price_inr * 100) open = order;
    }
    return { open };
  }

  async function webhook(raw, signature) {
    const hookSecret = env('RAZORPAY_WEBHOOK_SECRET');
    if (!hookSecret || !same(await hmac(hookSecret, raw), signature)) return reply({ error: 'Bad signature' }, 401);
    const event = JSON.parse(raw);
    const payment = event.payload?.payment?.entity;
    if (!['payment.captured', 'order.paid'].includes(event.event) || !payment) return reply({ ok: true });
    const order = await store.find(payment.order_id);
    if (order && payment.status === 'captured' && payment.amount === order.amount) await store.markPaid(order.order_id, payment.id);
    return reply({ ok: true });
  }

  async function act(req) {
    const raw = await req.text();
    const signature = req.headers.get('x-razorpay-signature');
    if (signature) return webhook(raw, signature);

    const body = JSON.parse(raw || '{}');
    const courses = (await store.courses()).filter((c) => c.status !== 'hidden');
    const priced = (c) => keys && c.status === 'live' && c.price_inr > 0;
    if (body.action === 'info') {
      const first = courses.find((c) => c.id === FIRST);
      return reply({
        on: courses.some(priced),
        test: Boolean(keyId?.startsWith('rzp_test_')),
        // Each course as the pages show it: rupees 0 means free (or payments off).
        courses: courses.map((c) => ({ id: c.id, title: c.title, rupees: priced(c) ? c.price_inr : 0, was: priced(c) ? (c.was_inr ?? null) : null, note: priced(c) ? (c.price_note ?? null) : null, status: c.status })),
        rupees: first && priced(first) ? first.price_inr : 0, // for pages loaded before courses existed
      });
    }
    if (!keys) return reply({ error: 'Payments are not switched on' }, 503);

    const user = await store.userFrom((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (!user) return reply({ error: 'Sign in first' }, 401);

    if (body.action === 'order') {
      const course = courses.find((c) => c.id === (body.course ?? FIRST));
      if (!course || course.status !== 'live') return reply({ error: 'This course is not open yet' }, 404);
      if (!priced(course)) return reply({ error: 'This course is free' }, 400);
      // Never charged twice for the same course.
      if (await store.paid(user.id, course.id)) return reply({ paid: true });
      // The price is set here, from the courses table, never taken from the browser.
      const show = (id, amount) => reply({ keyId, orderId: id, amount, course: course.id, title: course.title });
      const before = await earlier(user.id, course);
      if (before.paid) return reply(before.paid);
      if (before.open) return show(before.open.order_id, before.open.amount);
      const order = await razorpay('orders', { amount: course.price_inr * 100, currency: 'INR', receipt: crypto.randomUUID(), notes: { user_id: user.id, course_id: course.id } });
      await store.add({ order_id: order.id, user_id: user.id, amount: order.amount, course_id: course.id });
      return show(order.id, order.amount);
    }

    if (body.action === 'verify') {
      const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig } = body;
      const order = orderId && (await store.find(orderId));
      if (!order || order.user_id !== user.id) return reply({ error: 'Unknown order' }, 404);
      if (!same(await hmac(secret, `${orderId}|${paymentId}`), sig)) return reply({ error: 'Payment could not be verified' }, 400);
      // Money is only taken once captured; settle() does it if the account does not capture by itself.
      if (!(await settle(await razorpay(`payments/${paymentId}`), order))) return reply({ error: 'Payment is not complete' }, 400);
      return reply(receipt(order, paymentId));
    }
    return reply({ error: 'Unknown action' }, 400);
  }

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405);
    try {
      return await act(req);
    } catch (e) {
      console.error(e);
      return reply({ error: 'Something went wrong. Please try again: if you have already paid, we will find it and not charge you twice.' }, 500);
    }
  };
}
