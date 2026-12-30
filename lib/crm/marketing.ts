import { PLATFORMS, getResults, listAccounts, listPosts, zernioConfigured, type SocialAccount, type SocialPost, type SocialResults } from '@/lib/integrations/zernio';

// What the Marketing pages read. One place, so the overview and a network's
// own page can never show different numbers for the same days.

export const DAY_CHOICES = [7, 30, 90] as const;

export function resolveDays(raw: string | undefined): number {
  const n = parseInt(raw ?? '', 10);
  return (DAY_CHOICES as readonly number[]).includes(n) ? n : 30;
}

export const platformName = (id: string) => PLATFORMS.find((p) => p.id === id)?.name ?? id;

export type MarketingData =
  | { status: 'not_configured' }
  | { status: 'error'; message: string }
  | { status: 'ok'; days: number; accounts: SocialAccount[]; posts: SocialPost[]; results: SocialResults };

export async function getMarketing(days: number): Promise<MarketingData> {
  if (!zernioConfigured()) return { status: 'not_configured' };
  try {
    const [accounts, posts, results] = await Promise.all([listAccounts(), listPosts(100), getResults(days)]);
    return { status: 'ok', days, accounts: accounts.filter((a) => a.active), posts, results };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not load social media.' };
  }
}

type Row = NonNullable<SocialResults['allPosts']>[number];

/** Reach and engagements for each of the last four weeks of the window, oldest first. */
export function weekly(posts: Row[], now = new Date()): { label: string; posts: number; reach: number; engagements: number }[] {
  const weeks = [3, 2, 1, 0].map((back) => {
    const end = new Date(now.getTime() - back * 7 * 86400000);
    const start = new Date(end.getTime() - 7 * 86400000);
    return { start, end, label: `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, posts: 0, reach: 0, engagements: 0 };
  });
  for (const p of posts) {
    if (!p.publishedAt) continue;
    const t = new Date(p.publishedAt).getTime();
    const w = weeks.find((x) => t > x.start.getTime() && t <= x.end.getTime());
    if (w) { w.posts += 1; w.reach += p.reach; w.engagements += p.engagements; }
  }
  return weeks.map(({ label, posts: n, reach, engagements }) => ({ label, posts: n, reach, engagements }));
}
