import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { PLATFORMS, getResults, listAccounts, listPosts, zernioConfigured } from '@/lib/integrations/zernio';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET ?days=30 → connected accounts, recent and scheduled posts, and results.
export async function GET(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const canManage = profile.role === 'owner' || profile.role === 'admin';
  if (!zernioConfigured()) {
    return NextResponse.json({ configured: false, canManage, platforms: PLATFORMS, accounts: [], posts: [], results: null });
  }
  const asked = parseInt(new URL(request.url).searchParams.get('days') ?? '', 10);
  const days = Math.min(Math.max(Number.isFinite(asked) ? asked : 30, 7), 90);
  try {
    const [accounts, posts, results] = await Promise.all([listAccounts(), listPosts(100), getResults(days)]);
    return NextResponse.json({ configured: true, canManage, platforms: PLATFORMS, accounts, posts, results });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not load social media.' }, { status: 502 });
  }
}
