import Link from 'next/link';
import type { HomeData } from '@/lib/crm/home';
import { ASSISTANT_NAME } from '@/lib/assistant/config';

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
const usdShort = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${n < 0 ? '-' : ''}$${(a / 1_000_000).toFixed(2)}M`;
  if (a >= 10_000) return `${n < 0 ? '-' : ''}$${Math.round(a / 1000)}k`;
  return usd(n);
};
const num = (n: number) => n.toLocaleString('en-US');
const monthShort = (period: string) =>
  new Date(`${period.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
const dayLetter = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' });
const dayLong = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

function Tile({ label, value, sub, tone, href }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad'; href: string }) {
  return (
    <Link href={href} className="panel group p-5 text-center transition-colors hover:border-tulip/60">
      <p className="text-xs text-stone">{label}</p>
      <p className="mt-1.5 font-display text-3xl tabular-nums text-ink">{value}</p>
      {sub && <p className={'mt-1 text-xs ' + (tone === 'good' ? 'text-[#34D399]' : tone === 'bad' ? 'text-[#F87171]' : 'text-stone')}>{sub}</p>}
    </Link>
  );
}

function Panel({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="panel min-w-0 p-5 sm:p-6">
      <div className="mb-4 text-center">
        <h2 className="font-display text-lg">{title}</h2>
        {href && (
          <Link href={href} className="text-xs text-tulip hover:underline">
            {linkLabel ?? 'Open'}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function RankList({ rows, total }: { rows: { name: string; value: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink">{r.name}</span>
            <span className="shrink-0 tabular-nums text-stone">
              {num(r.value)}
              {total > 0 && <span className="ml-1.5 text-xs">{Math.round((r.value / total) * 100)}%</span>}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-blush">
            <div className="h-full rounded-full bg-tulip" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const ASKS = [
  'How did we do this month versus last month?',
  'Who owes us money and how late is it?',
  'Will we make payroll this Friday?',
  'Which location is behind on units?',
];

export function HomeView({ data, first, greeting, isOwner, todo = [] }: { data: HomeData; first: string; greeting: string; isOwner: boolean; todo?: string[] }) {
  const p = data.production;
  const b = data.books;
  const goalPct = p.goal > 0 ? Math.min(100, Math.round((p.monthUnits / p.goal) * 100)) : null;
  const vsLast = p.lastMonthToDate > 0 ? Math.round(((p.monthUnits - p.lastMonthToDate) / p.lastMonthToDate) * 100) : null;
  const maxDay = Math.max(1, ...p.daily.map((d) => d.units));
  const locations = (p.month?.locations ?? []).slice(0, 5).map((l) => ({ name: l.location || 'No location', value: l.units }));
  const people = (p.month?.by_staff ?? []).slice(0, 5).map((s) => ({ name: s.staff || 'Unassigned', value: s.units }));
  const maxRev = Math.max(1, ...b.months.map((m) => m.revenue));
  const lastMonthBooks = b.months[b.months.length - 1];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* ---------- Greeting ---------- */}
      <header className="panel panel-glow px-5 py-8 text-center sm:py-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pride-crest-white.png" alt="Pride Dealer Services" className="mx-auto h-20 w-auto" />
        <h1 className="mt-4 font-display text-3xl sm:text-4xl">
          {greeting}
          {first ? `, ${first}` : ''}
        </h1>
        <p className="mt-1.5 text-sm text-stone">{dayLong(data.today)} · Pride Dealer Services</p>

        {isOwner && (
          <form action="/crm/assistant" className="mx-auto mt-6 flex max-w-xl items-center gap-2">
            <input
              name="q"
              placeholder={`Ask ${ASSISTANT_NAME} anything about the business`}
              className="min-w-0 flex-1 rounded-full border border-line bg-ivory px-5 py-3 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip"
            />
            <button className="rounded-full bg-tulip px-5 py-3 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark">
              Ask
            </button>
          </form>
        )}
        {isOwner && (
          <div className="mx-auto mt-3 flex max-w-3xl flex-wrap justify-center gap-2">
            {ASKS.map((q) => (
              <Link
                key={q}
                href={`/crm/assistant?q=${encodeURIComponent(q)}`}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-stone transition-colors hover:border-tulip hover:text-ink"
              >
                {q}
              </Link>
            ))}
          </div>
        )}
      </header>

      {isOwner && todo.length > 0 && (
        <Link href="/crm/welcome" className="panel flex flex-col items-center gap-2 px-5 py-4 text-center transition-colors hover:border-tulip/60 sm:flex-row sm:justify-between sm:text-left">
          <span className="text-sm text-ink">
            <span className="font-display text-base">{todo.length} thing{todo.length === 1 ? '' : 's'} left to set up</span>
            <span className="block text-xs text-stone">{todo.join(', ')}</span>
          </span>
          <span className="shrink-0 rounded-full bg-tulip px-4 py-2 text-sm font-semibold text-[#08131A]">Open the to-do list</span>
        </Link>
      )}

      {/* ---------- Headline numbers ---------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label={`Units in ${data.monthLabel}`}
          value={p.ok ? num(p.monthUnits) : '—'}
          sub={
            !p.ok ? 'Production feed unavailable'
              : vsLast === null ? `${num(p.todayUnits)} today`
              : `${vsLast >= 0 ? '+' : ''}${vsLast}% vs last month to date`
          }
          tone={vsLast === null ? undefined : vsLast >= 0 ? 'good' : 'bad'}
          href="/crm/production"
        />
        <Tile
          label="Revenue this year"
          value={b.ytd ? usdShort(b.ytd.revenue) : '—'}
          sub={b.ytd ? `Net income ${usdShort(b.ytd.netIncome)} · ${Math.round(b.ytd.netMargin)}%` : b.status === 'not_configured' ? 'Books not connected' : 'Books unavailable'}
          tone={b.ytd && b.ytd.netIncome < 0 ? 'bad' : undefined}
          href="/crm/financials"
        />
        <Tile
          label="Cash per the books"
          value={b.cash !== null ? usdShort(b.cash) : '—'}
          sub={b.cash !== null && b.cash < 0 ? 'Bank accounts need reconciling' : b.apTotal !== null ? `${usdShort(b.apTotal)} owed to vendors` : undefined}
          tone={b.cash !== null && b.cash < 0 ? 'bad' : undefined}
          href="/crm/cashflow"
        />
        <Tile
          label="Owed to us"
          value={b.arTotal !== null ? usdShort(b.arTotal) : '—'}
          sub={b.arPastDue !== null ? (b.arPastDue > 0 ? `${usdShort(b.arPastDue)} past due` : 'Nothing past due') : undefined}
          tone={b.arPastDue !== null && b.arPastDue > 0 ? 'bad' : b.arPastDue === 0 ? 'good' : undefined}
          href="/crm/financials/ar"
        />
      </div>

      {/* ---------- Production ---------- */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Panel title="Units, last 14 days" href="/crm/production" linkLabel="Open production">
            {!p.ok ? (
              <p className="py-10 text-center text-sm text-stone">The production feed didn’t answer. Open Production to retry.</p>
            ) : (
              <>
                <div className="flex h-44 items-end gap-1.5 sm:gap-2">
                  {p.daily.map((d) => (
                    <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dayLong(d.day)}: ${num(d.units)} units`}>
                      <span className="text-[10px] tabular-nums text-stone">{d.units > 0 ? num(d.units) : ''}</span>
                      <div
                        className={'w-full rounded-t-md ' + (d.day === data.today ? 'bg-tulip' : 'bg-tulip/45')}
                        style={{ height: `${d.units > 0 ? Math.max(3, (d.units / maxDay) * 78) : 1}%` }}
                      />
                      <span className={'text-[10px] ' + (d.day === data.today ? 'text-ink' : 'text-stone')}>{dayLetter(d.day)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-5 border-t border-line pt-4">
                  {goalPct !== null ? (
                    <>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="text-stone">{data.monthLabel} goal</span>
                        <span className="tabular-nums text-ink">
                          {num(p.monthUnits)} of {num(p.goal)} · {goalPct}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-blush">
                        <div className="h-full rounded-full bg-tulip" style={{ width: `${Math.max(2, goalPct)}%` }} />
                      </div>
                    </>
                  ) : (
                    <p className="text-center text-xs text-stone">
                      {num(p.monthUnits)} units so far in {data.monthLabel}; last month finished at {num(p.lastMonthUnits)}.{' '}
                      <Link href="/crm/production" className="text-tulip hover:underline">Set a monthly goal</Link> to track pace here.
                    </p>
                  )}
                </div>
              </>
            )}
          </Panel>
        </div>

        <Panel title="This morning’s check" href="/crm/heartbeat" linkLabel="Open heartbeat">
          {!data.beat ? (
            <p className="py-8 text-center text-sm text-stone">No check has run yet. The first one runs on the next weekday morning.</p>
          ) : (
            <div className="text-center">
              <span
                className={
                  'inline-block rounded-full px-3 py-1 text-xs font-medium ' +
                  (data.beat.outcome === 'error' ? 'bg-[#F87171]/15 text-[#F87171]'
                    : data.beat.notable ? 'bg-[#FBBF24]/15 text-[#FBBF24]' : 'bg-[#34D399]/15 text-[#34D399]')
                }
              >
                {data.beat.outcome === 'error' ? 'Check failed' : data.beat.notable ? 'Needs a look' : 'All quiet'}
              </span>
              <p className="mt-3 text-sm text-ink">
                {data.beat.headline ?? (data.beat.notable ? 'Something crossed a threshold.' : 'Nothing crossed a threshold.')}
              </p>
              {data.beat.one_thing && <p className="mt-2 text-sm text-stone">{data.beat.one_thing}</p>}
              {data.beat.hand_off.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-left text-sm text-stone">
                  {data.beat.hand_off.slice(0, 3).map((h) => (
                    <li key={h} className="rounded-xl bg-blush/60 px-3 py-2">{h}</li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-stone">
                Ran {new Date(data.beat.ran_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' })} Dallas time
              </p>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={`Units by location, ${data.monthLabel}`} href="/crm/production" linkLabel="All locations">
          {locations.length ? <RankList rows={locations} total={p.monthUnits} /> : <p className="py-6 text-center text-sm text-stone">No units logged yet this month.</p>}
        </Panel>
        <Panel title={`Top producers, ${data.monthLabel}`} href="/crm/pay" linkLabel="Open pay">
          {people.length ? <RankList rows={people} total={p.monthUnits} /> : <p className="py-6 text-center text-sm text-stone">No units logged yet this month.</p>}
        </Panel>
      </div>

      {/* ---------- Money ---------- */}
      {b.status === 'ok' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <Panel title="Revenue by month" href="/crm/financials" linkLabel="Open financial reports">
              {b.months.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone">No posted activity this year yet.</p>
              ) : (
                <>
                  <div className="flex h-44 items-end gap-2">
                    {b.months.map((m) => (
                      <div key={m.period} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${monthShort(m.from)}: ${usd(m.revenue)} revenue, ${usd(m.netIncome)} net income`}>
                        <span className="hidden text-[10px] tabular-nums text-stone sm:block">{usdShort(m.revenue)}</span>
                        <div className="w-full rounded-t-md bg-tulip/70" style={{ height: `${Math.max(3, (m.revenue / maxRev) * 78)}%` }} />
                        <span className="text-[10px] text-stone">{monthShort(m.from)}</span>
                      </div>
                    ))}
                  </div>
                  {lastMonthBooks && (
                    <p className="mt-4 border-t border-line pt-4 text-center text-xs text-stone">
                      Latest month with activity: {monthShort(lastMonthBooks.from)} · {usd(lastMonthBooks.revenue)} revenue ·{' '}
                      <span className={lastMonthBooks.netIncome < 0 ? 'text-[#F87171]' : 'text-ink'}>{usd(lastMonthBooks.netIncome)} net income</span>
                      {b.asOf ? ` · books through ${new Date(`${b.asOf.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : ''}
                    </p>
                  )}
                </>
              )}
            </Panel>
          </div>
          <Panel title="Who owes us" href="/crm/financials/ar" linkLabel="Open receivables">
            {b.topAr.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone">No open invoices.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {b.topAr.map((r) => (
                  <li key={r.customer} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{r.customer}</span>
                      <span className={'text-xs ' + (r.pastDue > 0 ? 'text-[#F87171]' : 'text-stone')}>
                        {r.pastDue > 0 ? `${usd(r.pastDue)} over 30 days late` : 'On time'}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink">{usd(r.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {/* ---------- Shortcuts ---------- */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { href: '/crm/staff', label: 'Team', value: `${num(data.counts.activeStaff)} active` },
          { href: '/crm/pay', label: 'Pay', value: 'This period' },
          { href: '/crm/recruiting', label: 'Recruiting', value: 'Hiring pipeline' },
          { href: '/crm/leads', label: 'Leads', value: data.counts.newLeads > 0 ? `${num(data.counts.leads)} · ${data.counts.newLeads} new` : num(data.counts.leads) },
          { href: '/crm/recon', label: 'Car count check', value: 'Us vs auction' },
          { href: '/crm/social', label: 'Social media', value: 'Post and results' },
        ].map((s) => (
          <Link key={s.href} href={s.href} className="panel px-4 py-4 text-center transition-colors hover:border-tulip/60">
            <p className="font-display text-base text-ink">{s.label}</p>
            <p className="mt-0.5 text-xs text-stone">{s.value}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
