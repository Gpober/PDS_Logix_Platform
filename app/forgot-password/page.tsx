'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createBrowserSupabase } from '@/lib/supabase/client';

// Ask for a password reset email. The link in that email comes back through
// /auth/callback (which signs the person in) and lands on /reset-password,
// where they choose the new password themselves.
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createBrowserSupabase();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/reset-password')}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    // The same message whether or not the address has an account, so this page
    // cannot be used to find out who does.
    setSent(true);
  }

  const field = 'w-full rounded-xl border border-line bg-white px-4 py-3 outline-none focus:border-ink';

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-5">
      <form onSubmit={handleSubmit} className="w-full max-w-sm">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pds-crest.svg" alt="" className="mx-auto mb-4 h-14 w-14" />
          <p className="eyebrow">Team CRM</p>
          <h1 className="mb-3 font-display text-3xl">Reset your password</h1>
          <p className="mb-6 text-sm text-stone">
            Enter your email and we will send a link to choose a new password.
          </p>
        </div>

        {sent ? (
          <p className="mb-6 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
            If that email has an account, a reset link is on its way. Open it on this device, in this
            browser.
          </p>
        ) : (
          <>
            <label className="mb-1.5 block text-sm text-stone" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={field + ' mb-5'}
              placeholder="you@pdslogix.com"
              autoComplete="email"
              required
            />

            {error && <p className="mb-4 text-sm text-tulip">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-tulip px-6 py-3 text-ivory transition-colors hover:bg-tulip-dark disabled:opacity-60"
            >
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </>
        )}

        <p className="mt-6 text-center text-sm text-stone">
          <Link href="/login" className="underline hover:text-ink">
            Back to sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
