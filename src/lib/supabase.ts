import { createBrowserClient } from '@supabase/ssr';

export const url = import.meta.env.VITE_SUPABASE_URL as string;
export const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — see .env.example');
}

// Every app on *.jaeg.click shares one sign-in: the session is a cookie on the
// parent domain, so signing in on any subdomain signs you in on all of them.
// Locally there is no parent domain to share, and the cookie stays on the host.
const hostname = typeof location === 'undefined' ? '' : location.hostname;
const onJaegClick = hostname === 'jaeg.click' || hostname.endsWith('.jaeg.click');

export const supabase = createBrowserClient(url, anonKey, {
  cookieOptions: onJaegClick
    ? { domain: '.jaeg.click', path: '/', sameSite: 'lax', secure: true, maxAge: 400 * 24 * 60 * 60 }
    : undefined,
});
