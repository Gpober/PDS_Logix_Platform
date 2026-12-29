import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { connectLink, zernioConfigured } from '@/lib/integrations/zernio';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// POST { platform } → { url }: the page the owner opens to sign in on that
// platform. The sign-in happens on the platform's own site; no password ever
// passes through this app.
export async function POST(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  if (profile.role !== 'owner' && profile.role !== 'admin') {
    return NextResponse.json({ error: 'Only an owner or admin can connect accounts.' }, { status: 403 });
  }
  if (!zernioConfigured()) return NextResponse.json({ error: 'Social media is not set up yet.' }, { status: 400 });
  const { platform } = (await request.json().catch(() => ({}))) as { platform?: string };
  try {
    const origin = new URL(request.url).origin;
    const url = await connectLink(String(platform ?? ''), `${origin}/crm/social?connected=1`);
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not start the connection.' }, { status: 400 });
  }
}
