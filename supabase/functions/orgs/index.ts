import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handler } from './handler.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const must = <T>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data;
};

const store = {
  userFrom: async (token: string) => (token ? (await db.auth.getUser(token)).data.user : null),
  isAdmin: async (id: string) => Boolean(must(await db.from('admins').select('user_id').eq('user_id', id).maybeSingle())),
  /** False if the code is taken. */
  addOrg: async (org: object) => {
    const { error } = await db.from('orgs').insert(org);
    if (error?.code === '23505') return false;
    if (error) throw error;
    return true;
  },
  /** The highest ID, '' when there is none yet, null when there is no such organisation. */
  lastLogin: async (code: string) => {
    if (!must(await db.from('orgs').select('code').eq('code', code).maybeSingle())) return null;
    return must(await db.from('org_logins').select('login').eq('org', code).order('login', { ascending: false }).limit(1))![0]?.login ?? '';
  },
  addUser: async (email: string, password: string) => must(await db.auth.admin.createUser({ email, password, email_confirm: true })).user!.id,
  removeUser: async (id: string) => must(await db.auth.admin.deleteUser(id)),
  addLogin: async (row: object) => must(await db.from('org_logins').insert(row)),
  findLogins: async (logins: string[]) => must(await db.from('org_logins').select('login, user_id').in('login', logins))!,
  setPassword: async (id: string, password: string) => must(await db.auth.admin.updateUserById(id, { password })),
};

// verify_jwt is off, as for payments: the handler checks every caller itself, and only admins pass.
Deno.serve(handler(store));
