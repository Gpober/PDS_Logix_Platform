'use client';

import { useCallback, useEffect, useState } from 'react';

type Connector = { id: string; label: string; token_prefix: string; created_by_email: string | null; created_at: string; last_used_at: string | null; revoked_at: string | null };
const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never');

// Connector links: create one, copy it once, revoke it any time.
export function SettingsConnectors() {
  const [list, setList] = useState<Connector[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/connectors', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load connectors.');
      setList(data.connectors);
      setError('');
    } catch (e) {
      setList([]);
      setError(e instanceof Error ? e.message : 'Could not load connectors.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/settings/connectors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create the connector.');
      setFresh(data.url);
      setCopied(false);
      setLabel('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the connector.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setError('');
    try {
      const res = await fetch(`/api/settings/connectors?id=${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not revoke the connector.');
      setRevoking(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke the connector.');
    }
  }

  const input = 'min-w-0 flex-1 rounded-xl border border-line bg-ivory px-4 py-2.5 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip';

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-stone">
        A connector lets an AI assistant such as Claude work with PDS from outside this site: units, payroll, the books,
        leads, recruiting and social media. It can look things up freely, and it previews any change before making it.
        Add the link in Claude under Settings → Connectors → Add custom connector.
      </p>
      <p className="rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-4 py-3 text-center text-sm text-ink">
        Anyone with a link can read and change PDS data. Treat it like a password, make one per person, and revoke it if
        it is ever shared by mistake.
      </p>

      {error && <p className="rounded-xl border border-[#F87171]/40 bg-[#F87171]/10 px-4 py-3 text-center text-sm text-ink">{error}</p>}

      <form onSubmit={create} className="flex flex-col gap-2 sm:flex-row">
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name it, for example: Claude (Nelson)" maxLength={80} className={input} />
        <button disabled={busy || !label.trim()} className="rounded-full bg-tulip px-5 py-2.5 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark disabled:opacity-50">
          {busy ? 'Creating' : 'Create connector'}
        </button>
      </form>

      {fresh && (
        <div className="space-y-2 rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 p-4">
          <p className="text-center text-sm font-medium text-ink">Copy this link now. It is shown only once.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={fresh} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-line bg-ivory px-3 py-2 font-mono text-xs text-ink" />
            <button
              onClick={async () => { await navigator.clipboard.writeText(fresh); setCopied(true); }}
              className="rounded-full bg-[#34D399] px-4 py-2 text-sm font-semibold text-[#06281C]"
            >
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <div className="text-center">
            <button onClick={() => setFresh(null)} className="text-xs text-stone underline hover:text-ink">I saved it, hide this</button>
          </div>
        </div>
      )}

      <div className="divide-y divide-line rounded-xl border border-line">
        {list === null && <p className="p-4 text-center text-sm text-stone">Loading</p>}
        {list !== null && list.length === 0 && !error && <p className="p-4 text-center text-sm text-stone">No connectors yet. Create the first one above.</p>}
        {(list ?? []).map((c) => (
          <div key={c.id} className="flex flex-col items-center justify-between gap-3 p-4 text-center sm:flex-row sm:text-left">
            <div className="min-w-0">
              <div className="truncate font-medium text-ink">
                {c.label}
                {c.revoked_at && <span className="ml-2 rounded-full bg-stone/20 px-2 py-0.5 text-[11px] font-normal text-stone">Revoked</span>}
              </div>
              <div className="text-xs text-stone">
                Starts with <span className="font-mono">{c.token_prefix}</span> · Created {when(c.created_at)}
                {c.created_by_email ? ` by ${c.created_by_email}` : ''} · Last used {when(c.last_used_at)}
              </div>
            </div>
            {!c.revoked_at &&
              (revoking === c.id ? (
                <span className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-stone">It stops working at once.</span>
                  <button onClick={() => revoke(c.id)} className="rounded-full bg-[#F87171] px-3 py-1.5 font-semibold text-[#1A0B0B]">Revoke</button>
                  <button onClick={() => setRevoking(null)} className="text-stone hover:text-ink">Keep</button>
                </span>
              ) : (
                <button onClick={() => setRevoking(c.id)} className="shrink-0 rounded-full border border-line px-4 py-1.5 text-xs text-ink hover:border-[#F87171]">Revoke</button>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
