'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type Platform = { id: string; name: string };
type Account = { id: string; platform: string; username: string | null; active: boolean };
type State = { configured: boolean; canManage: boolean; platforms: Platform[]; accounts: Account[] };

// Which social accounts are connected, with a Connect button for each platform.
export function SettingsSocial() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/social/overview?days=7', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load social accounts.');
      setState(data);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load social accounts.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function connect(platform: string) {
    setBusy(platform);
    setError('');
    try {
      const res = await fetch('/api/social/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start the connection.');
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the connection.');
      setBusy('');
    }
  }

  if (error && !state) return <p className="text-center text-sm text-[#F87171]">{error}</p>;
  if (!state) return <p className="text-center text-sm text-stone">Loading</p>;
  if (!state.configured) return <p className="text-center text-sm text-stone">Social media is not switched on for this site yet.</p>;

  return (
    <div className="space-y-4">
      {error && <p className="text-center text-sm text-[#F87171]">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {state.platforms.map((p) => {
          const account = state.accounts.find((a) => a.platform === p.id && a.active);
          return (
            <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
              <div className="min-w-0">
                <div className="font-medium text-ink">{p.name}</div>
                <div className={'truncate text-xs ' + (account ? 'text-[#34D399]' : 'text-stone')}>
                  {account ? `Connected${account.username ? ` as ${account.username}` : ''}` : 'Not connected'}
                </div>
              </div>
              {state.canManage && (
                <button
                  onClick={() => connect(p.id)}
                  disabled={busy !== ''}
                  className={'shrink-0 rounded-full px-4 py-1.5 text-xs disabled:opacity-50 ' + (account ? 'border border-line text-ink hover:border-tulip' : 'bg-tulip font-semibold text-[#08131A] hover:bg-tulip-dark')}
                >
                  {busy === p.id ? 'Opening' : account ? 'Reconnect' : 'Connect'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-stone">
        You sign in on each platform’s own page; this site never sees the password. Plan and schedule posts on{' '}
        <Link href="/crm/social" className="text-tulip hover:underline">Marketing → Social Media</Link>.
      </p>
    </div>
  );
}
