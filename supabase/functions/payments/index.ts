import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handler } from './handler.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const must = <T>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data;
};
const table = () => db.from('purchases');

const store = {
  userFrom: async (token: string) => (await db.auth.getUser(token)).data.user,
  courses: async () => must(await db.from('courses').select('id, title, price_inr, was_inr, price_note, status').order('created_at'))!,
  paid: async (id: string, course: string) =>
    must(await table().select('order_id').eq('user_id', id).eq('course_id', course).eq('status', 'paid').limit(1))!.length > 0,
  unpaid: async (id: string, course: string) =>
    must(await table().select('order_id, amount').eq('user_id', id).eq('course_id', course).eq('status', 'created').order('created_at', { ascending: false }).limit(5))!,
  add: async (order: object) => must(await table().insert(order)),
  find: async (id: string) => must(await table().select('*').eq('order_id', id).maybeSingle()),
  markPaid: async (id: string, paymentId: string) =>
    must(await table().update({ status: 'paid', payment_id: paymentId, paid_at: new Date().toISOString() }).eq('order_id', id).eq('status', 'created')),
};

// verify_jwt is off because Razorpay's webhook has no Supabase token; the handler checks every caller itself.
Deno.serve(handler({ env: (k: string) => Deno.env.get(k), store, fetch }));
