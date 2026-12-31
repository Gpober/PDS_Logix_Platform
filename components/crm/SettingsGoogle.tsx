'use client';

import { useCallback, useEffect, useState } from 'react';

type Status = { configured: boolean; connected: boolean; email: string | null; canReadMail: boolean; canSendMail: boolean; canReadDrive: boolean };

// One Google connection for the mailbox, Drive, the cash-forecast sheet and
// sending reports.
export function SettingsGoogle() {
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      // A hard stop: without one, a request that never answers leaves this
      // section on "Loading" for good. Fifteen seconds is far longer than the check takes.
      const res = await fetch('/api/google/oauth/status', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not check the Google connection.');
      setSt(data);
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      setError(timedOut ? 'The Google check took too long to answer.' : e instanceof Error ? e.message : 'Could not check the Google connection.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <div className="space-y-2 text-center">
        <p className="text-sm text-[#F87171]">{error}</p>
        <button onClick={() => { setSt(null); load(); }} className="rounded-full border border-line px-4 py-1.5 text-sm text-ink hover:border-tulip">Try again</button>
      </div>
    );
  }
  if (!st) return <p className="text-center text-sm text-stone">Loading</p>;
  if (!st.configured) {
    return <p className="text-center text-sm text-stone">Google is not switched on for this site yet: its Google client settings are missing.</p>;
  }

  const rows: [string, boolean, string][] = [
    ['Read the mailbox', st.canReadMail, 'Mailbox page and Zordon can read and search mail. Nothing is moved or deleted.'],
    ['Send mail', st.canSendMail, 'Reports and replies you confirm go out from this address.'],
    ['Browse Drive', st.canReadDrive, 'Documents page and Zordon can find and open files. Nothing is changed.'],
  ];
  const partial = st.connected && rows.some(([, ok]) => !ok);
  const start = '/api/google/oauth/start?to=/crm/settings';

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
        <span className="text-sm text-ink">
          {st.connected ? <>Connected as <strong>{st.email ?? 'a Google account'}</strong></> : 'Not connected yet.'}
        </span>
        <span className="flex items-center gap-2">
          <a href={start} className={'rounded-full px-5 py-2 text-sm ' + (st.connected && !partial ? 'border border-line text-ink hover:border-tulip' : 'bg-tulip font-semibold text-[#08131A] hover:bg-tulip-dark')}>
            {st.connected ? 'Reconnect' : 'Connect Google'}
          </a>
          {st.connected &&
            (confirming ? (
              <>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await fetch('/api/google/oauth/disconnect', { method: 'POST' }).catch(() => null);
                    setBusy(false);
                    setConfirming(false);
                    load();
                  }}
                  className="rounded-full bg-[#F87171] px-4 py-2 text-sm font-semibold text-[#1A0B0B] disabled:opacity-50"
                >
                  Disconnect
                </button>
                <button onClick={() => setConfirming(false)} className="text-sm text-stone hover:text-ink">Keep</button>
              </>
            ) : (
              <button onClick={() => setConfirming(true)} className="rounded-full border border-line px-4 py-2 text-sm text-ink hover:border-[#F87171]">Disconnect</button>
            ))}
        </span>
      </div>

      {partial && (
        <p className="rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-4 py-3 text-center text-sm text-ink">
          This connection was made before mailbox and Drive access were added. Press Reconnect and approve the new permissions.
        </p>
      )}

      <ul className="grid gap-2 sm:grid-cols-3">
        {rows.map(([name, ok, what]) => (
          <li key={name} className="rounded-xl border border-line p-3 text-center">
            <div className="text-sm font-medium text-ink">{name}</div>
            <div className={'text-xs ' + (ok ? 'text-[#34D399]' : 'text-stone')}>{ok ? 'On' : 'Off'}</div>
            <p className="mt-1 text-xs text-stone">{what}</p>
          </li>
        ))}
      </ul>
      <p className="text-center text-xs text-stone">
        Sign in with the mailbox the business runs on. You approve the permissions on Google’s own page; this site never sees the password.
      </p>
    </div>
  );
}
