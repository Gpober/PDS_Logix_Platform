import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { cancelPost, zernioConfigured } from '@/lib/integrations/zernio';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// DELETE → cancel a post that has not gone out yet. Owner/admin only.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await getCurrentProfile();
  if (!profile) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  if (profile.role !== 'owner' && profile.role !== 'admin') {
    return NextResponse.json({ error: 'Only an owner or admin can cancel a post.' }, { status: 403 });
  }
  if (!zernioConfigured()) return NextResponse.json({ error: 'Social media is not set up yet.' }, { status: 400 });
  try {
    return NextResponse.json(await cancelPost((await params).id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not cancel that post.' }, { status: 400 });
  }
}
