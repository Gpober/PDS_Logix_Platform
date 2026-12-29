'use client';

import { useMemo, useState } from 'react';

// A month of posts: what is scheduled, what went out, and empty days to fill.
// Clicking a day starts a post for that day; clicking a post shows it in full.

export type CalendarPost = {
  id: string;
  status: string;
  content: string;
  scheduledFor: string | null;
  publishedAt: string | null;
  platforms: { platform: string; status: string; url: string | null }[];
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const whenOf = (p: CalendarPost) => p.scheduledFor || p.publishedAt;
const tone = (status: string) =>
  status === 'scheduled' ? 'border-tulip/60 bg-tulip/15 text-ink'
    : status === 'published' ? 'border-[#34D399]/40 bg-[#34D399]/10 text-ink'
    : status === 'failed' || status === 'partial' ? 'border-[#F87171]/50 bg-[#F87171]/10 text-ink'
    : 'border-line bg-blush text-stone';
const label = (status: string) =>
  ({ scheduled: 'Scheduled', published: 'Published', failed: 'Failed', partial: 'Partly published', draft: 'Draft', publishing: 'Publishing', cancelled: 'Cancelled', pending_approval: 'Waiting for approval' } as Record<string, string>)[status] ?? status;

export function SocialCalendar({
  posts,
  nameOf,
  canManage,
  onPickDay,
  onCancel,
}: {
  posts: CalendarPost[];
  nameOf: (platform: string) => string;
  canManage: boolean;
  onPickDay: (day: string) => void;
  onCancel: (id: string) => Promise<string | null>; // resolves to an error message, or null when done
}) {
  const [cursor, setCursor] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [open, setOpen] = useState<CalendarPost | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarPost[]>();
    for (const p of posts) {
      const w = whenOf(p);
      if (!w) continue;
      const d = new Date(w);
      if (Number.isNaN(d.getTime())) continue;
      const k = key(d);
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    for (const list of map.values()) list.sort((a, b) => String(whenOf(a)).localeCompare(String(whenOf(b))));
    return map;
  }, [posts]);

  const today = key(new Date());
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const cells: (Date | null)[] = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate() }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  const monthCount = cells.reduce((n, d) => n + (d ? (byDay.get(key(d))?.filter((p) => p.status === 'scheduled').length ?? 0) : 0), 0);
  const step = (n: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
  const nav = 'rounded-full border border-line px-3 py-1.5 text-sm text-ink transition-colors hover:border-tulip';

  return (
    <div>
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <div className="text-center sm:text-left">
          <h2 className="font-display text-xl">Calendar</h2>
          <p className="text-xs text-stone">
            {monthCount === 0 ? 'Nothing scheduled this month.' : `${monthCount} scheduled this month.`}
            {canManage ? ' Click a day to plan a post for it.' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => step(-1)} className={nav} aria-label="Previous month">‹</button>
          <span className="min-w-[9.5rem] text-center font-display text-base">
            {cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <button onClick={() => step(1)} className={nav} aria-label="Next month">›</button>
          <button onClick={() => { const n = new Date(); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); }} className={nav}>Today</button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 text-center text-xs text-stone">
            {WEEKDAYS.map((d) => <div key={d} className="pb-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((d, i) => {
              if (!d) return <div key={`x${i}`} className="min-h-[92px] rounded-xl bg-ivory/40" />;
              const k = key(d);
              const list = byDay.get(k) ?? [];
              const past = k < today;
              return (
                <div
                  key={k}
                  className={'group flex min-h-[92px] flex-col rounded-xl border p-1.5 ' + (k === today ? 'border-tulip' : 'border-line') + (past ? ' opacity-70' : '')}
                >
                  <div className="flex items-center justify-between">
                    <span className={'text-xs tabular-nums ' + (k === today ? 'font-semibold text-tulip' : 'text-stone')}>{d.getDate()}</span>
                    {canManage && !past && (
                      <button
                        onClick={() => onPickDay(k)}
                        className="rounded-full px-1.5 text-sm leading-none text-stone opacity-0 transition-opacity hover:text-tulip focus:opacity-100 group-hover:opacity-100"
                        aria-label={`Plan a post for ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
                      >
                        +
                      </button>
                    )}
                  </div>
                  <div className="mt-1 space-y-1">
                    {list.slice(0, 3).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => { setOpen(p); setConfirming(false); setProblem(''); }}
                        className={'block w-full truncate rounded-md border px-1.5 py-1 text-left text-[11px] ' + tone(p.status)}
                        title={p.content}
                      >
                        {new Date(String(whenOf(p))).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · {p.content || '(no text)'}
                      </button>
                    ))}
                    {list.length > 3 && <div className="text-center text-[11px] text-stone">+{list.length - 3} more</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap justify-center gap-4 text-[11px] text-stone">
        <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-tulip/60 align-middle" />Scheduled</span>
        <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-[#34D399]/60 align-middle" />Published</span>
        <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-[#F87171]/60 align-middle" />Failed</span>
      </div>

      {open && (
        <div className="mt-4 rounded-xl border border-line bg-ivory p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-ink">
              {label(open.status)} · {new Date(String(whenOf(open))).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
            </span>
            <button onClick={() => setOpen(null)} className="text-xs text-stone hover:text-ink">Close</button>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-ink">{open.content || '(no text)'}</p>
          <p className="mt-2 text-xs text-stone">
            {open.platforms.map((x) => `${nameOf(x.platform)} (${label(x.status)})`).join(', ')}
          </p>
          {open.platforms.some((x) => x.url) && (
            <p className="mt-1 text-xs">
              {open.platforms.filter((x) => x.url).map((x) => (
                <a key={x.platform} href={String(x.url)} target="_blank" rel="noreferrer" className="mr-3 text-tulip hover:underline">View on {nameOf(x.platform)}</a>
              ))}
            </p>
          )}
          {canManage && open.status === 'scheduled' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!confirming ? (
                <button onClick={() => setConfirming(true)} className="rounded-full border border-line px-4 py-1.5 text-xs text-ink hover:border-[#F87171]">Cancel this post</button>
              ) : (
                <>
                  <span className="text-xs text-stone">It will not be published. This can’t be undone.</span>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const err = await onCancel(open.id);
                      setBusy(false);
                      if (err) setProblem(err);
                      else setOpen(null);
                    }}
                    className="rounded-full bg-[#F87171] px-4 py-1.5 text-xs font-semibold text-[#1A0B0B] disabled:opacity-50"
                  >
                    {busy ? 'Cancelling' : 'Yes, cancel it'}
                  </button>
                  <button onClick={() => setConfirming(false)} className="text-xs text-stone hover:text-ink">Keep it</button>
                </>
              )}
            </div>
          )}
          {problem && <p className="mt-2 text-xs text-[#F87171]">{problem}</p>}
        </div>
      )}
    </div>
  );
}
