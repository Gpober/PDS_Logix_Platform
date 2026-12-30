import { PLATFORMS } from '@/lib/integrations/zernio';
import { DAY_CHOICES, getMarketing, platformName, resolveDays } from '@/lib/crm/marketing';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { Kpi } from '@/components/crm/FinReport';
import { MarketingTabs } from '@/components/crm/MarketingTabs';

export const dynamic = 'force-dynamic';

const nf = (n: number) => Number(n || 0).toLocaleString('en-US');
const pct = (n: number | null) => (n === null ? '–' : `${n}%`);

// Marketing at a glance, built like the Financials overview: the totals across
// the top, one card per network underneath, and every figure opens its detail.
export default async function MarketingOverview({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const days = resolveDays((await searchParams).days);
  const m = await getMarketing(days);

  const chips = (
    <div className="flex flex-wrap gap-2">
      {DAY_CHOICES.map((d) => (
        <a
          key={d}
          href={`/crm/marketing?days=${d}`}
          className={'rounded-full border px-4 py-2 text-sm ' + (d === days ? 'border-tulip bg-tulip/15 font-medium text-ink' : 'border-line text-stone hover:text-ink')}
        >
          Last {d} days
        </a>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <CrmHeader title="Marketing" />
      <MarketingTabs />
      {m.status === 'not_configured' && <Empty>Social media is not switched on for this site yet.</Empty>}
      {m.status === 'error' && <Empty>Couldn’t load social media: {m.message}</Empty>}
      {m.status === 'ok' && (() => {
        const t = m.results.totals;
        const connected = new Set(m.accounts.map((a) => a.platform));
        const scheduled = m.posts.filter((p) => p.status === 'scheduled').length;
        const top = m.results.posts.slice(0, 5);
        const cards = PLATFORMS.map((p) => ({
          ...p,
          account: m.accounts.find((a) => a.platform === p.id) ?? null,
          stats: m.results.platforms.find((x) => x.platform === p.id) ?? null,
        }))
          // Only the networks that are his: connected, or with posts in this period.
          .filter((c) => c.account || (c.stats?.posts ?? 0) > 0)
          .sort((a, b) => (b.stats?.engagements ?? 0) - (a.stats?.engagements ?? 0));
        return (
          <>
            {chips}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Kpi label="Accounts connected" value={nf(connected.size)} href="/crm/social" />
              <Kpi label="Posts" value={nf(t.posts)} sub={`last ${days} days`} />
              <Kpi label="Reach" value={nf(t.reach)} />
              <Kpi label="Views" value={nf(t.views)} />
              <Kpi label="Engagements" value={nf(t.engagements)} />
              <Kpi label="Scheduled" value={nf(scheduled)} sub="waiting to go out" href="/crm/social" />
            </div>

            <div>
              <p className="mb-3 text-xs uppercase tracking-wider text-stone">Your networks, last {days} days</p>
              {cards.length === 0 && (
                <p className="rounded-2xl border border-line bg-white p-5 text-sm text-stone">
                  No network is connected yet. <a href="/crm/social" className="font-medium text-tulip hover:underline">Connect one</a> and it will show here.
                </p>
              )}
              <ul className="grid gap-3 sm:grid-cols-2">
                {cards.map((c) => (
                  <li key={c.id}>
                    <a href={`/crm/marketing/${c.id}?days=${days}`} className="block rounded-2xl border border-line bg-white p-5 transition-colors hover:border-tulip">
                      <span className="flex items-start justify-between gap-3">
                        <span>
                          <span className="block font-display text-lg text-ink">{c.name}</span>
                          {c.account?.username && <span className="block text-xs text-stone">{c.account.username}</span>}
                        </span>
                        {c.account ? (
                          <span className="shrink-0 rounded-full border border-[#34D399]/50 bg-[#34D399]/15 px-3 py-1 text-xs font-semibold text-[#34D399]">Connected</span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-line px-3 py-1 text-xs text-stone">Not connected</span>
                        )}
                      </span>
                      <span className="mt-4 grid grid-cols-4 gap-2 text-center">
                        {[
                          ['Posts', nf(c.stats?.posts ?? 0)],
                          ['Reach', nf(c.stats?.reach ?? 0)],
                          ['Engagements', nf(c.stats?.engagements ?? 0)],
                          ['Rate', pct(c.stats?.engagementRate ?? null)],
                        ].map(([k, v]) => (
                          <span key={k} className="block">
                            <span className="block font-display text-lg tabular-nums text-ink">{v}</span>
                            <span className="block text-[11px] uppercase tracking-wider text-stone">{k}</span>
                          </span>
                        ))}
                      </span>
                      <span className="mt-4 block text-right text-sm font-medium text-tulip">See detail ›</span>
                    </a>
                  </li>
                ))}
              </ul>
              {cards.length > 0 && (
                <p className="mt-3 text-sm text-stone">
                  Only connected networks are shown. <a href="/crm/social" className="font-medium text-tulip hover:underline">Connect another</a>
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="mb-3 text-xs uppercase tracking-wider text-stone">Best posts, last {days} days</p>
              {top.length === 0 ? (
                <p className="text-sm text-stone">No published posts with results in this period yet. Networks can take a day to report numbers.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {top.map((p) => (
                    <li key={p.platform + p.id} className="py-3 text-sm">
                      <a href={`/crm/marketing/${p.platform}?days=${days}`} className="font-medium text-tulip hover:underline">{platformName(p.platform)}</a>
                      <span className="text-stone"> · {nf(p.engagements)} engagements · {nf(p.reach)} reach</span>
                      <p className="mt-1 text-ink">{p.content || '(no text)'}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        );
      })()}
    </div>
  );
}
