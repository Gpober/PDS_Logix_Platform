'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserSupabase } from '@/lib/supabase/client';
import { consumeRecoveryLink } from '@/lib/supabase/recovery';

// Choose a new password. Reached from the reset email, which signs the person
// in as it arrives, so it only works with a session.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<'checking' | 'signed-in' | 'signed-out'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      // Arriving straight from the reset email: the link signs the person in.
      const link = await consumeRecoveryLink();
      if (link === 'failed' || new URLSearchParams(window.location.search).get('link') === 'expired') {
        setReady('signed-out');
        return;
      }
      try {
        const { data } = await createBrowserSupabase().auth.getUser();
        setReady(data.user ? 'signed-in' : 'signed-out');
      } catch {
        setReady('signed-out');
      }
    })();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setLoading(true);
    const { error } = await createBrowserSupabase().auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    router.push('/crm');
    router.refresh();
  }

  const field = 'w-full rounded-xl border border-line bg-white px-4 py-3 outline-none focus:border-ink';

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-5">
      <form onSubmit={handleSubmit} className="w-full max-w-sm">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pride-logo-white.png" alt="Pride Dealer Services" className="mx-auto mb-4 h-28 w-auto" />
          <p className="eyebrow">Team CRM</p>
          <h1 className="mb-6 font-display text-3xl">Choose a new password</h1>
        </div>

        {ready === 'checking' && <p className="text-center text-sm text-stone">One moment…</p>}

        {ready === 'signed-out' && (
          <p className="text-center text-sm text-stone">
            This reset link has expired or was already used.{' '}
            <Link href="/forgot-password" className="underline hover:text-ink">
              Send a new one
            </Link>
            .
          </p>
        )}

        {ready === 'signed-in' && (
          <>
            <label className="mb-1.5 block text-sm text-stone" htmlFor="password">
              New password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field + ' mb-4'}
              autoComplete="new-password"
              required
            />
            <label className="mb-1.5 block text-sm text-stone" htmlFor="confirm">
              New password again
            </label>
            <input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={field + ' mb-5'}
              autoComplete="new-password"
              required
            />

            {error && <p className="mb-4 text-sm text-tulip">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-tulip px-6 py-3 text-ivory transition-colors hover:bg-tulip-dark disabled:opacity-60"
            >
              {loading ? 'Saving…' : 'Save new password'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
