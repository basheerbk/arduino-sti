// The simulator opens only for signed-in people. This checks for a saved sign-in and sends everyone
// else to sign in (or to finish setting up), then brings them back to the same address.
// It is a screen lock, not protection: the files themselves are public.
import { SUPABASE_URL, SETUP_KEY } from './config.js';

export const SESSION_KEY = SUPABASE_URL && `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const signedIn = SESSION_KEY && localStorage.getItem(SESSION_KEY);
if (SESSION_KEY && !(signedIn && localStorage.getItem(SETUP_KEY))) {
  sessionStorage.setItem('after-login', location.pathname + location.search + location.hash);
  location.replace(signedIn ? '/learn.html#/welcome' : '/learn.html#/signin');
}
