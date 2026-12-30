// Zernio (zernio.com): posts to LinkedIn, Facebook, Instagram, TikTok, YouTube,
// X, Threads and Google Business Profile through each platform's official API.
// PDS's accounts live in PDS's own Zernio profile, whose id is kept in
// app_settings. Server-only.
//
// Auth: ZERNIO_API_KEY (sk_...) as a Bearer token, set in Vercel. Until it is
// set, the Social page shows a setup notice and nothing else is attempted.
import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';

const BASE = process.env.ZERNIO_BASE_URL || 'https://zernio.com/api/v1';
const PROFILE_KEY = 'zernio_profile_id';
const PROFILE_NAME = 'Pride Dealer Services';
const PROFILE_EXTERNAL_ID = 'pds-main';

export const PLATFORMS = [
  { id: 'linkedin', name: 'LinkedIn' },
  { id: 'facebook', name: 'Facebook' },
  { id: 'instagram', name: 'Instagram' },
  { id: 'googlebusiness', name: 'Google Business Profile' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'twitter', name: 'X (Twitter)' },
  { id: 'threads', name: 'Threads' },
] as const;

export type PlatformId = (typeof PLATFORMS)[number]['id'];
export const PLATFORM_IDS = PLATFORMS.map((p) => p.id) as string[];

export type SocialAccount = { id: string; platform: string; username: string | null; active: boolean };
export type SocialPost = {
  id: string;
  status: string;
  content: string;
  scheduledFor: string | null;
  publishedAt: string | null;
  platforms: { platform: string; status: string; url: string | null }[];
};
export type SocialResults = {
  days: number;
  totals: { posts: number; reach: number; views: number; engagements: number; engagementRate: number | null };
  platforms: { platform: string; posts: number; reach: number; views: number; engagements: number; engagementRate: number | null }[];
  posts: { id: string; platform: string; publishedAt: string | null; content: string; url: string | null; engagements: number; reach: number; views: number }[];
  /** Every post with results in the window (up to 100), best first. `posts` is the top ten of these. */
  allPosts?: { id: string; platform: string; publishedAt: string | null; content: string; url: string | null; engagements: number; reach: number; views: number }[];
};

export function zernioConfigured(): boolean {
  return Boolean(process.env.ZERNIO_API_KEY) && serviceConfigured();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<{ data: Json; status: number }> {
  const key = process.env.ZERNIO_API_KEY;
  if (!key) throw new Error('Social media is not set up yet: the Zernio key is missing from this site’s settings.');
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const text = await res.text();
  let data: Json = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text.slice(0, 300) };
  }
  if (!res.ok) throw new Error(`Zernio ${res.status}: ${data?.error || data?.message || res.statusText}`);
  return { data, status: res.status };
}

/** PDS's profile id: saved in app_settings, created at Zernio the first time an account is connected. */
export async function getProfileId({ create = true }: { create?: boolean } = {}): Promise<string | null> {
  const db = createServiceSupabase();
  const { data: saved } = await db.from('app_settings').select('value').eq('key', PROFILE_KEY).maybeSingle();
  if (saved?.value) return saved.value as string;
  if (!create) return null;
  const { data } = await call('POST', '/profiles', { name: PROFILE_NAME, externalId: PROFILE_EXTERNAL_ID }, { 'Idempotency-Key': `${PROFILE_EXTERNAL_ID}-profile` });
  const id: string | undefined = data?.profile?._id;
  if (!id) throw new Error('Zernio returned no profile.');
  const { error } = await db.from('app_settings').upsert({ key: PROFILE_KEY, value: id, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Could not save the social profile: ${error.message}`);
  return id;
}

export async function listAccounts(): Promise<SocialAccount[]> {
  const profileId = await getProfileId({ create: false });
  if (!profileId) return [];
  const { data } = await call('GET', `/accounts?profileId=${encodeURIComponent(profileId)}`);
  return ((data?.accounts || []) as Json[]).map((a) => ({
    id: String(a._id),
    platform: String(a.platform),
    username: a.username || a.displayName || null,
    active: a.isActive !== false,
  }));
}

/** The link an owner opens to sign in on a platform and attach that account to PDS's profile. */
export async function connectLink(platform: string, redirectUrl?: string): Promise<string> {
  if (!PLATFORM_IDS.includes(platform)) throw new Error(`Unknown platform "${platform}".`);
  const profileId = await getProfileId();
  const q = new URLSearchParams({ profileId: profileId as string });
  if (redirectUrl && /^https:\/\/\S+$/.test(redirectUrl)) q.set('redirect_url', redirectUrl);
  const { data } = await call('GET', `/connect/${platform}?${q}`);
  if (!data?.authUrl) throw new Error('Zernio returned no link.');
  return String(data.authUrl);
}

export type PostInput = {
  content: string;
  platforms: string[];
  mediaUrls?: string[];
  mode?: 'now' | 'schedule';
  at?: string;
  timezone?: string;
  title?: string;
};

/** Publish or schedule a post. The caller is responsible for a person having approved it. */
export async function createPost({ content, platforms, mediaUrls = [], mode = 'schedule', at, timezone = 'America/Chicago', title }: PostInput) {
  const accounts = await listAccounts();
  const targets: { platform: string; accountId: string }[] = [];
  const missing: string[] = [];
  for (const p of platforms) {
    const acct = accounts.find((a) => a.platform === p && a.active);
    if (!acct) missing.push(p);
    else targets.push({ platform: p, accountId: acct.id });
  }
  if (missing.length) throw new Error(`No connected ${missing.join(', ')} account. Connect it on the Social Media page first.`);
  if (!targets.length) throw new Error('Choose at least one account.');
  if (mode === 'schedule') {
    const when = at ? new Date(at).getTime() : NaN;
    if (Number.isNaN(when)) throw new Error('Scheduling needs a valid date and time.');
    if (when < Date.now() - 60_000) throw new Error('That time has already passed.');
  }
  const body: Record<string, unknown> = {
    content,
    ...(mediaUrls.length ? { mediaItems: mediaUrls.map((url) => ({ type: /\.(mp4|mov|webm)(\?|$)/i.test(url) ? 'video' : 'image', url })) } : {}),
    platforms: targets.map((t) =>
      t.platform === 'youtube'
        ? { ...t, platformSpecificData: { title: (title || content).slice(0, 100), madeForKids: false } }
        : t,
    ),
  };
  if (mode === 'now') body.publishNow = true;
  else {
    body.scheduledFor = at;
    body.timezone = timezone;
  }
  const requestId = `pds-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { data, status } = await call('POST', '/posts', body, { 'x-request-id': requestId });
  const post = data?.post;
  if (!post) throw new Error('Zernio returned no post.');
  return {
    postId: String(post._id),
    status: String(post.status),
    platforms: ((post.platforms || []) as Json[]).map((p) => ({ platform: String(p.platform), status: String(p.status), error: p.errorMessage as string | undefined, url: (p.platformPostUrl as string) || null })),
    warning: status === 207 ? (data?.error as string | undefined) : undefined,
  };
}

export async function listPosts(limit = 20): Promise<SocialPost[]> {
  const profileId = await getProfileId({ create: false });
  if (!profileId) return [];
  const { data } = await call('GET', `/posts?profileId=${encodeURIComponent(profileId)}&limit=${limit}`);
  return ((data?.posts || []) as Json[]).map((p) => ({
    id: String(p._id),
    status: String(p.status),
    content: String(p.content || '').slice(0, 600),
    scheduledFor: p.scheduledFor || null,
    publishedAt: p.publishedAt || null,
    platforms: ((p.platforms || []) as Json[]).map((x) => ({ platform: String(x.platform), status: String(x.status), url: x.platformPostUrl || null })),
  }));
}

/** Remove a post that has not gone out yet. A published post is refused here:
 *  taking something down from a platform is a different, public act. */
export async function cancelPost(id: string): Promise<{ cancelled: true; content: string; scheduledFor: string | null }> {
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(id)) throw new Error('That is not a post id.');
  const profileId = await getProfileId({ create: false });
  const { data } = await call('GET', `/posts/${id}`);
  const post = (data?.post ?? data) as Json;
  if (!post?._id) throw new Error('That post was not found.');
  const owner = String(post.profileId?._id ?? post.profileId ?? '');
  if (profileId && owner && owner !== profileId) throw new Error('That post does not belong to PDS.');
  const status = String(post.status);
  if (!['scheduled', 'draft', 'pending_approval', 'cancelled'].includes(status)) {
    throw new Error(`That post is ${status}, so it cannot be cancelled from here.`);
  }
  await call('DELETE', `/posts/${id}`);
  return { cancelled: true, content: String(post.content || '').slice(0, 200), scheduledFor: post.scheduledFor || null };
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Engagements, reach and views from whatever a platform reported. */
export function readMetrics(a: Record<string, unknown> = {}) {
  const engagements = num(a.engagements) || num(a.likes) + num(a.comments) + num(a.shares) + num(a.saves) + num(a.clicks);
  const views = num(a.views) || num(a.impressions) || num(a.videoViews);
  const reach = num(a.reach) || num(a.impressions) || views;
  return { engagements, reach, views };
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const rate = (eng: number, reach: number) => (reach > 0 ? Math.round((eng / reach) * 1000) / 10 : null);

/** Results for PDS's posts over the last `days` days, by platform and by post. */
export async function getResults(days = 30): Promise<SocialResults> {
  const empty: SocialResults = { days, totals: { posts: 0, reach: 0, views: 0, engagements: 0, engagementRate: null }, platforms: [], posts: [] };
  const profileId = await getProfileId({ create: false });
  if (!profileId) return empty;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const q = new URLSearchParams({ profileId, fromDate: ymd(from), toDate: ymd(to), limit: '100' });
  const { data } = await call('GET', `/analytics?${q}`);
  const posts = ((data?.posts || []) as Json[]).map((p) => ({
    id: String(p._id || p.postId || ''),
    platform: String(p.platform || ''),
    publishedAt: (p.publishedAt as string) || null,
    content: String(p.content || p.text || '').slice(0, 200),
    url: (p.platformPostUrl as string) || null,
    ...readMetrics(p.analytics || {}),
  }));
  const by: Record<string, { platform: string; posts: number; reach: number; views: number; engagements: number }> = {};
  for (const p of posts) {
    const e = (by[p.platform] ||= { platform: p.platform, posts: 0, reach: 0, views: 0, engagements: 0 });
    e.posts += 1;
    e.reach += p.reach;
    e.views += p.views;
    e.engagements += p.engagements;
  }
  const platforms = Object.values(by)
    .map((e) => ({ ...e, engagementRate: rate(e.engagements, e.reach) }))
    .sort((a, b) => b.engagements - a.engagements);
  const totals = platforms.reduce(
    (t, e) => ({ posts: t.posts + e.posts, reach: t.reach + e.reach, views: t.views + e.views, engagements: t.engagements + e.engagements }),
    { posts: 0, reach: 0, views: 0, engagements: 0 },
  );
  return {
    days,
    totals: { ...totals, engagementRate: rate(totals.engagements, totals.reach) },
    platforms,
    posts: posts.sort((a, b) => b.engagements - a.engagements).slice(0, 10),
    allPosts: posts,
  };
}
