import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { isAdmin } from '../lib/drive';
import { supabase } from '../lib/supabase';
import { inputClass, messageOf, primaryButton, subtleButton } from '../ui';

type Access = 'checking' | 'admin' | 'denied' | { error: string };

/**
 * Lets in the one account in `site_admins`, the same check the Hexmap and Firework
 * Fund use. This only decides what to show: the database refuses everyone else
 * whatever the page does.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  // undefined until the session is known, null when signed out.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [access, setAccess] = useState<Access>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? '');
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    setAccess('checking');
    isAdmin().then(
      (yes) => !stale && setAccess(yes ? 'admin' : 'denied'),
      (e) => !stale && setAccess({ error: messageOf(e) }),
    );
    return () => {
      stale = true;
    };
  }, [userId, attempt]);

  if (userId === null) return <SignIn />;
  if (userId === undefined || access === 'checking') return <div className="p-8 text-zinc-400">Loading…</div>;
  if (access === 'admin') return children;
  return (
    <Card title={access === 'denied' ? 'This drive is private' : "Couldn't check your access"}>
      <p className="text-sm text-zinc-400">
        {access === 'denied' ? `${email || 'This account'} doesn't have access to it.` : access.error}
      </p>
      {access !== 'denied' && (
        <button className={`${primaryButton} w-full`} onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      )}
      <button className={`${subtleButton} w-full`} onClick={() => void supabase.auth.signOut()}>
        Sign out of jaeg.click
      </button>
    </Card>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = window.location.origin + window.location.pathname;

  async function oauth(provider: 'github' | 'discord') {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: back } });
    if (error) setError(error.message);
  }

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: back } });
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <Card title="Sign in to Storage">
      <button className={`${subtleButton} w-full`} onClick={() => oauth('github')}>
        Continue with GitHub
      </button>
      <button className={`${subtleButton} w-full`} onClick={() => oauth('discord')}>
        Continue with Discord
      </button>
      {sent ? (
        <p className="text-sm text-emerald-400">Check your email for a sign-in link, and open it in this browser.</p>
      ) : (
        <form onSubmit={sendLink} className="space-y-3">
          <input
            type="email"
            required
            aria-label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
          <button type="submit" className={`${primaryButton} w-full`}>
            Send magic link
          </button>
        </form>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      <a href="https://jaeg.click" className="block text-center text-xs text-zinc-500 hover:text-zinc-300">
        ← Back to the portfolio
      </a>
    </Card>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-80 space-y-3 rounded-xl bg-zinc-900 p-6">
        <h1 className="text-lg font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
