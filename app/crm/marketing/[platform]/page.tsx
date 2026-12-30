import { notFound } from 'next/navigation';
import { PLATFORM_IDS } from '@/lib/integrations/zernio';
import { DAY_CHOICES, getMarketing, platformName, resolveDays, weekly } from '@/lib/crm/marketing';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { Kpi } from '@/components/crm/FinReport';
import { BackButton } from '@/components/crm/BackButton';

export const dynamic = 'force-dynamic';

const nf = (n: number) => Number(n || 0).toLocaleString('en-US');

// One network: its account, its numbers, how the last four weeks went, and
// every post behind those numbers.
export default async function MarketingNetwork({ params, searchParams }: { params: Promise<{ platform: string }>; searchParams: Promise<{ days?: string }> }) {
  const { platform } = await params;
  if (!PLATFORM_IDS.includes(platform)) notFound();
  const days = resolveDays((await searchParams).days);
  const m = await getMarketing(days);
  const name = platformName(platform);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <BackButton href={`/crm/marketing?days=${days}`} label="Marketing overview" />
      <CrmHeader title={name} />
      {m.status === 'not_configured' && <Empty>Social media is not switched on for this site yet.</Empty>}
      {m.status === 'error' && <Empty>Couldn’t load social media: {m.message}</Empty>}
      {m.status === 'ok' && (() => {
        const accounts = m.accounts.filter((a) => a.platform === platform);
        const stats = m.results.platforms.find((x) => x.platform === platform) ?? { posts: 0, reach: 0, views: 0, engagements: 0, engagementRate: null };
        const posts = (m.results.allPosts ?? m.results.posts).filter((p) => p.platform === platform);
        const weeks = weekly(posts);
        const peak = Math.max(1, ...weeks.map((w) => w.reach));
        const waiting = m.posts.filter((p) => p.status === 'scheduled' && p.platforms.some((x) => x.platform === platform));
        return (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {accounts.length > 0 ? (
                accounts.map((a) => (
                  <span key={a.id} className="rounded-full border border-[#34D399]/50 bg-[#34D399]/15 px-3 py-1.5 text-sm font-semibold text-[#34D399]">
                    Connected{a.username ? ` · ${a.username}` : ''}
                  </span>
                ))
              ) : (
                <>
                  <span className="rounded-full border border-line px-3 py-1.5 text-sm text-stone">Not connected</span>
                  <a href="/crm/social" className="text-sm font-medium text-tulip hover:underline">Connect {name}</a>
                </>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {DAY_CHOICES.map((d) => (
                <a
                  key={d}
                  href={`/crm/marketing/${platform}?days=${d}`}
                  className={'rounded-full border px-4 py-2 text-sm ' + (d === days ? 'border-tulip bg-tulip/15 font-medium text-ink' : 'border-line text-stone hover:text-ink')}
                >
                  Last {d} days
                </a>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Kpi label="Posts" value={nf(stats.posts)} />
              <Kpi label="Reach" value={nf(stats.reach)} />
              <Kpi label="Views" value={nf(stats.views)} />
              <Kpi label="Engagements" value={nf(stats.engagements)} />
              <Kpi label="Engagement rate" value={stats.engagementRate === null ? '–' : `${stats.engagementRate}%`} />
              <Kpi label="Scheduled" value={nf(waiting.length)} href="/crm/social" />
            </div>

            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="mb-3 text-xs uppercase tracking-wider text-stone">Reach, last four weeks</p>
              <ul className="space-y-2">
                {weeks.map((w) => (
                  <li key={w.label} className="flex items-center gap-3 text-sm">
                    <span className="w-32 shrink-0 text-stone">{w.label}</span>
                    <span className="h-3 flex-1 overflow-hidden rounded-full bg-ivory">
                      <span className="block h-full rounded-full bg-tulip" style={{ width: `${(w.reach / peak) * 100}%` }} />
                    </span>
                    <span className="w-28 shrink-0 text-right tabular-nums text-ink">{nf(w.reach)} <span className="text-stone">· {w.posts} post{w.posts === 1 ? '' : 's'}</span></span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-line bg-white p-5">
              <p className="mb-3 text-xs uppercase tracking-wider text-stone">Every post, last {days} days</p>
              {posts.length === 0 ? (
                <p className="text-sm text-stone">No published {name} posts with results in this period yet. Networks can take a day to report numbers.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {posts.map((p) => (
                    <li key={p.id} className="py-3 text-sm">
                      <p className="text-stone">
                        {p.publishedAt ? new Date(p.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No date'} · {nf(p.engagements)} engagements · {nf(p.reach)} reach · {nf(p.views)} views
                      </p>
                      <p className="mt-1 text-ink">{p.content || '(no text)'}</p>
                      {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-medium text-tulip hover:underline">Open the post</a>}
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
