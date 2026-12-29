'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SocialCalendar } from './SocialCalendar';

type Platform = { id: string; name: string };
type Account = { id: string; platform: string; username: string | null; active: boolean };
type Post = { id: string; status: string; content: string; scheduledFor: string | null; publishedAt: string | null; platforms: { platform: string; status: string; url: string | null }[] };
type Results = {
  totals: { posts: number; reach: number; views: number; engagements: number; engagementRate: number | null };
  platforms: { platform: string; posts: number; reach: number; engagements: number; engagementRate: number | null }[];
  posts: { id: string; platform: string; content: string; url: string | null; engagements: number; reach: number }[];
};
type Overview = { configured: boolean; canManage: boolean; platforms: Platform[]; accounts: Account[]; posts: Post[]; results: Results | null };

const nf = (n: number) => Number(n || 0).toLocaleString('en-US');
const card = 'rounded-2xl border border-line bg-white p-6';
const input = 'w-full rounded-xl border border-line bg-ivory px-4 py-3 text-sm outline-none focus:border-ink';
const ghost = 'rounded-xl border border-line px-4 py-2 text-sm hover:border-ink disabled:opacity-50';
const primary = 'rounded-xl bg-tulip px-5 py-2.5 text-sm font-semibold text-ivory hover:bg-tulip-dark disabled:opacity-50';

export function SocialDesk() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);

  const [content, setContent] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<'now' | 'schedule'>('schedule');
  const [at, setAt] = useState('');
  const [media, setMedia] = useState('');
  const [review, setReview] = useState(false);
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState('');
  const [connecting, setConnecting] = useState('');
  const composeRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/social/overview?days=${days}`, { cache: 'no-store' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not load social media.');
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load social media.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const nameOf = (id: string) => data?.platforms.find((p) => p.id === id)?.name ?? id;
  const accounts = (data?.accounts ?? []).filter((a) => a.active);
  const connected = Array.from(new Set(accounts.map((a) => a.platform)));
  const picked = Array.from(chosen).filter((p) => connected.includes(p));
  const ready = content.trim().length > 0 && picked.length > 0 && (mode === 'now' || at !== '');

  function toggle(p: string) {
    setReview(false);
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  }

  async function connect(platform: string) {
    setConnecting(platform);
    setNotice('');
    try {
      const res = await fetch('/api/social/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not start the connection.');
      window.location.href = d.url;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not start the connection.');
      setConnecting('');
    }
  }

  async function post() {
    setPosting(true);
    setNotice('');
    try {
      const res = await fetch('/api/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          platforms: picked,
          mode,
          at: mode === 'schedule' ? new Date(at).toISOString() : undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          mediaUrls: media.split(/\s+/).filter(Boolean),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Post failed.');
      const failed = (d.platforms ?? []).filter((p: { status: string }) => p.status === 'failed');
      setNotice(
        failed.length
          ? `Sent, but ${failed.map((p: { platform: string; error?: string }) => `${nameOf(p.platform)} failed${p.error ? ` (${p.error})` : ''}`).join('; ')}.`
          : mode === 'now' ? 'Posted.' : 'Scheduled.',
      );
      setContent('');
      setMedia('');
      setChosen(new Set());
      setReview(false);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Post failed.');
    } finally {
      setPosting(false);
    }
  }

  if (loading && !data) return <p className="text-sm text-stone">Loading…</p>;
  if (error && !data) {
    return (
      <div className={card}>
        <p className="text-sm">{error}</p>
        <button onClick={load} className={`${ghost} mt-3`}>Try again</button>
      </div>
    );
  }
  if (!data) return null;

  if (!data.configured) {
    return (
      <div className={card}>
        <h2 className="font-display text-xl">Social media is not switched on yet</h2>
        <p className="mt-2 text-sm text-stone">
          Posting runs through Zernio, the same service the other platforms use. Add the Zernio key to this site’s
          settings in Vercel as <code className="text-ink">ZERNIO_API_KEY</code>, redeploy, and this page turns into the
          posting desk: connect accounts, write and schedule posts, and see results.
        </p>
      </div>
    );
  }

  const r = data.results;

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-stone">{error}</p>}

      <section className={card}>
        <h2 className="font-display text-xl">Connected accounts</h2>
        {accounts.length === 0 ? (
          <p className="mt-2 text-sm text-stone">No accounts are connected yet. Connect one below to start posting.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {accounts.map((a) => (
              <span key={a.id} className="rounded-full border border-tulip/40 bg-blush px-3 py-1 text-sm">
                {nameOf(a.platform)}
                {a.username ? ` · @${String(a.username).replace(/^@/, '')}` : ''}
              </span>
            ))}
          </div>
        )}
        {data.canManage ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.platforms.filter((p) => !connected.includes(p.id)).map((p) => (
              <button key={p.id} onClick={() => connect(p.id)} disabled={connecting !== ''} className={ghost}>
                {connecting === p.id ? 'Opening…' : `Connect ${p.name}`}
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-stone">An owner or admin connects new accounts.</p>
        )}
        <p className="mt-3 text-xs text-stone">You sign in on the platform’s own page. This app never sees the password.</p>
      </section>

      <section className={card}>
        <SocialCalendar
          posts={data.posts}
          nameOf={nameOf}
          canManage={data.canManage}
          onPickDay={(day) => {
            setMode('schedule');
            setAt(`${day}T10:00`);
            setReview(false);
            setNotice('');
            composeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          onCancel={async (id) => {
            try {
              const res = await fetch(`/api/social/posts/${id}`, { method: 'DELETE' });
              const body = await res.json().catch(() => ({}));
              if (!res.ok) return body.error || 'Could not cancel that post.';
              await load();
              return null;
            } catch {
              return 'Could not reach the server. Try again.';
            }
          }}
        />
      </section>

      {data.canManage && (
        <section ref={composeRef} className={`${card} scroll-mt-24 space-y-4`}>
          <h2 className="font-display text-xl">New post</h2>
          <label className="block text-sm">
            <span className="mb-1 block text-stone">What do you want to say?</span>
            <textarea value={content} onChange={(e) => { setContent(e.target.value); setReview(false); }} rows={5} maxLength={3000} className={input} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-stone">Image or video links (optional, one per line)</span>
            <textarea value={media} onChange={(e) => { setMedia(e.target.value); setReview(false); }} rows={2} placeholder="https://…" className={input} />
          </label>
          <fieldset>
            <legend className="mb-2 text-sm text-stone">Post to</legend>
            {connected.length === 0 ? (
              <p className="text-sm text-stone">Connect an account first.</p>
            ) : (
              <div className="flex flex-wrap gap-4">
                {connected.map((p) => (
                  <label key={p} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={chosen.has(p)} onChange={() => toggle(p)} className="h-4 w-4" />
                    {nameOf(p)}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-stone">When</span>
              <select value={mode} onChange={(e) => { setMode(e.target.value === 'now' ? 'now' : 'schedule'); setReview(false); }} className={`${input} w-auto`}>
                <option value="schedule">Schedule for later</option>
                <option value="now">Post now</option>
              </select>
            </label>
            {mode === 'schedule' && (
              <label className="text-sm">
                <span className="mb-1 block text-stone">Date and time (your local time)</span>
                <input type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); setReview(false); }} className={`${input} w-auto`} />
              </label>
            )}
            {!review && (
              <button onClick={() => { setNotice(''); setReview(true); }} disabled={!ready || posting} className={primary}>
                Review post
              </button>
            )}
          </div>
          {review && (
            <div className="rounded-xl border border-tulip/50 bg-blush p-4">
              <p className="text-sm">
                {mode === 'now' ? 'This will be published now' : `This will be published on ${new Date(at).toLocaleString()}`} to{' '}
                <strong>{picked.map(nameOf).join(', ')}</strong>. It is public once it goes out.
              </p>
              <p className="mt-2 whitespace-pre-wrap rounded-lg border border-line bg-ivory p-3 text-sm">{content}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={post} disabled={posting} className={primary}>
                  {posting ? 'Working…' : mode === 'now' ? 'Publish now' : 'Schedule post'}
                </button>
                <button onClick={() => setReview(false)} disabled={posting} className={ghost}>Keep editing</button>
              </div>
            </div>
          )}
          {notice && <p className="text-sm" role="status">{notice}</p>}
          <p className="text-xs text-stone">Keep posts factual: no invented customer quotes, numbers or guarantees.</p>
        </section>
      )}
      {!data.canManage && notice && <p className="text-sm" role="status">{notice}</p>}

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Results</h2>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period" className={`${input} w-auto py-2`}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
        {!r || r.totals.posts === 0 ? (
          <p className="text-sm text-stone">No published posts with results in this period yet. Platforms can take a day to report numbers.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 text-center md:grid-cols-4">
              {([['Posts', nf(r.totals.posts)], ['Reach', nf(r.totals.reach)], ['Engagements', nf(r.totals.engagements)], ['Engagement rate', r.totals.engagementRate === null ? '–' : `${r.totals.engagementRate}%`]] as const).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-blush p-4">
                  <div className="font-display text-2xl">{v}</div>
                  <div className="text-xs text-stone">{k}</div>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left text-stone">
                    <th className="py-1 pr-4 font-normal">Platform</th>
                    <th className="pr-4 text-right font-normal">Posts</th>
                    <th className="pr-4 text-right font-normal">Reach</th>
                    <th className="pr-4 text-right font-normal">Engagements</th>
                    <th className="text-right font-normal">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {r.platforms.map((p) => (
                    <tr key={p.platform} className="border-t border-line">
                      <td className="py-2 pr-4">{nameOf(p.platform)}</td>
                      <td className="pr-4 text-right tabular-nums">{nf(p.posts)}</td>
                      <td className="pr-4 text-right tabular-nums">{nf(p.reach)}</td>
                      <td className="pr-4 text-right tabular-nums">{nf(p.engagements)}</td>
                      <td className="text-right tabular-nums">{p.engagementRate === null ? '–' : `${p.engagementRate}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="mb-2 text-sm text-stone">Top posts</h3>
              <ul className="space-y-3">
                {r.posts.slice(0, 5).map((p) => (
                  <li key={p.platform + p.id} className="text-sm">
                    <div className="text-xs text-stone">{nameOf(p.platform)} · {nf(p.engagements)} engagements · {nf(p.reach)} reach</div>
                    <div className="truncate">
                      {p.content || '(no text)'}
                      {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" className="ml-2 text-tulip hover:underline">Open</a>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>

      <section className={card}>
        <h2 className="font-display text-xl">Recent and scheduled posts</h2>
        {data.posts.length === 0 ? (
          <p className="mt-2 text-sm text-stone">Nothing has been posted or scheduled yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.posts.map((p) => (
              <li key={p.id} className="border-t border-line pt-3 text-sm first:border-0 first:pt-0">
                <div className="truncate">{p.content || '(no text)'}</div>
                <div className="text-xs text-stone">
                  {p.status}
                  {p.scheduledFor ? ` · ${new Date(p.scheduledFor).toLocaleString()}` : ''} · {p.platforms.map((x) => `${nameOf(x.platform)} (${x.status})`).join(', ')}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
