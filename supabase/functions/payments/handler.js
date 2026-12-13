// Razorpay payments. The browser never decides that something was paid: this does, after checking
// Razorpay's signature. Kept free of Deno imports so it can be tested with Node (handler.test.mjs).
//
// Secrets (Supabase > Edge Functions > Secrets):
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   test keys start rzp_test_
//   COURSE_PRICE_INR                        whole rupees, e.g. 499
//   RAZORPAY_WEBHOOK_SECRET                 optional but wanted: unlocks buyers whose browser closed
// Until the first three are set, payments are off and nothing is locked.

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

/** `store`: userFrom(token), paid(userId), add(order), find(orderId), markPaid(orderId, paymentId). */
export function handler({ env, store, fetch }) {
  const keyId = env('RAZORPAY_KEY_ID');
  const secret = env('RAZORPAY_KEY_SECRET');
  const rupees = Number(env('COURSE_PRICE_INR'));
  const on = Boolean(keyId && secret && Number.isInteger(rupees) && rupees > 0);

  const razorpay = async (path, body) => {
    const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Razorpay answered ${res.status}`);
    return res.json();
  };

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
    if (body.action === 'info') return reply({ on, rupees: on ? rupees : 0, test: Boolean(keyId?.startsWith('rzp_test_')) });
    if (!on) return reply({ error: 'Payments are not switched on' }, 503);

    const user = await store.userFrom((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
    if (!user) return reply({ error: 'Sign in first' }, 401);

    if (body.action === 'order') {
      if (await store.paid(user.id)) return reply({ paid: true });
      // The price is set here, never taken from the browser.
      const order = await razorpay('orders', { amount: rupees * 100, currency: 'INR', receipt: crypto.randomUUID(), notes: { user_id: user.id } });
      await store.add({ order_id: order.id, user_id: user.id, amount: order.amount });
      return reply({ keyId, orderId: order.id, amount: order.amount });
    }

    if (body.action === 'verify') {
      const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig } = body;
      const order = orderId && (await store.find(orderId));
      if (!order || order.user_id !== user.id) return reply({ error: 'Unknown order' }, 404);
      if (!same(await hmac(secret, `${orderId}|${paymentId}`), sig)) return reply({ error: 'Payment could not be verified' }, 400);
      let payment = await razorpay(`payments/${paymentId}`);
      // Money is only taken once captured; do it here if the account does not capture by itself.
      if (payment.status === 'authorized') payment = await razorpay(`payments/${paymentId}/capture`, { amount: order.amount, currency: 'INR' });
      if (payment.status !== 'captured' || payment.order_id !== orderId || payment.amount !== order.amount) return reply({ error: 'Payment is not complete' }, 400);
      await store.markPaid(orderId, paymentId);
      return reply({ paid: true });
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
      return reply({ error: 'Something went wrong. You were not charged twice; try again.' }, 500);
    }
  };
}
