import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { PLATFORM_IDS, createPost, zernioConfigured } from '@/lib/integrations/zernio';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// POST { content, platforms[], mode: 'now' | 'schedule', at?, timezone?, mediaUrls?[], title? }
// Owner/admin only. The person pressing Post on the page is the approval, so this
// publishes (or schedules) for real. Nothing else in the app calls it.
export async function POST(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  if (profile.role !== 'owner' && profile.role !== 'admin') {
    return NextResponse.json({ error: 'Only an owner or admin can post.' }, { status: 403 });
  }
  if (!zernioConfigured()) return NextResponse.json({ error: 'Social media is not set up yet.' }, { status: 400 });

  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const content = typeof b.content === 'string' ? b.content.trim().slice(0, 3000) : '';
  const platforms = Array.isArray(b.platforms) ? b.platforms.filter((p): p is string => typeof p === 'string' && PLATFORM_IDS.includes(p)) : [];
  if (!content) return NextResponse.json({ error: 'Write something to post.' }, { status: 400 });
  if (!platforms.length) return NextResponse.json({ error: 'Choose at least one account.' }, { status: 400 });
  const mediaUrls = Array.isArray(b.mediaUrls)
    ? b.mediaUrls.filter((u): u is string => typeof u === 'string' && /^https:\/\/\S+$/.test(u)).slice(0, 10)
    : [];
  try {
    const result = await createPost({
      content,
      platforms: Array.from(new Set(platforms)),
      mode: b.mode === 'now' ? 'now' : 'schedule',
      at: typeof b.at === 'string' ? b.at : undefined,
      timezone: typeof b.timezone === 'string' && b.timezone.length < 60 ? b.timezone : 'America/Chicago',
      mediaUrls,
      title: typeof b.title === 'string' ? b.title.slice(0, 100) : undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Post failed.' }, { status: 400 });
  }
}
