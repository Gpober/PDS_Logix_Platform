import { createClient } from '@supabase/supabase-js';
import { createBrowserSupabase } from './client';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config';

// Password reset, without the browser-bound half.
//
// The app's normal client uses PKCE: it leaves a "code verifier" in this
// browser and the returning link only works where that verifier is. A reset
// email is routinely opened somewhere else (a mail app's browser, another
// device, or another hostname of this same site), and then the link fails with
// "PKCE code verifier not found". So the reset request goes out through a
// one-off client using the implicit flow: the emailed link comes back carrying
// the session in the URL fragment, which works wherever it is opened.

/** Send the reset email. Resolves with an error message, or null when sent. */
export async function sendPasswordReset(email: string, redirectTo: string): Promise<string | null> {
  const oneOff = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await oneOff.auth.resetPasswordForEmail(email, { redirectTo });
  return error ? error.message : null;
}

export type RecoveryResult = 'none' | 'signed-in' | 'failed';

/**
 * If this page was opened from a reset email, take the session out of the URL
 * fragment, sign the person in on this hostname and clean the address bar.
 * 'none' means the address carried no reset link at all.
 */
export async function consumeRecoveryLink(): Promise<RecoveryResult> {
  if (typeof window === 'undefined' || !window.location.hash) return 'none';
  const params = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const failed = params.get('error') || params.get('error_code');
  if (!failed && !(accessToken && refreshToken && params.get('type') === 'recovery')) return 'none';

  // The tokens must not linger in the address bar or the history.
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (failed || !accessToken || !refreshToken) return 'failed';

  const { error } = await createBrowserSupabase().auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  return error ? 'failed' : 'signed-in';
}
