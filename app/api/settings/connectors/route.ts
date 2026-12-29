import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { serviceConfigured } from '@/lib/supabase/service';
import { createConnector, listConnectors, revokeConnector } from '@/lib/crm/connectors';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function owner() {
  const profile = await getCurrentProfile();
  if (!profile) return { error: NextResponse.json({ error: 'Please sign in again.' }, { status: 401 }) };
  if (profile.role !== 'owner' && profile.role !== 'admin') {
    return { error: NextResponse.json({ error: 'Only an owner or admin can manage connectors.' }, { status: 403 }) };
  }
  if (!serviceConfigured()) return { error: NextResponse.json({ error: 'Connectors are not available: the site is missing its database key.' }, { status: 503 }) };
  return { profile };
}

export async function GET() {
  const who = await owner();
  if (who.error) return who.error;
  try {
    return NextResponse.json({ connectors: await listConnectors() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not load connectors.' }, { status: 500 });
  }
}

// POST { label } → creates a link. The full address is in the response once
// and is never retrievable again.
export async function POST(request: Request) {
  const who = await owner();
  if (who.error) return who.error;
  const body = (await request.json().catch(() => ({}))) as { label?: unknown };
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : '';
  if (!label) return NextResponse.json({ error: 'Give the connector a name.' }, { status: 400 });
  try {
    const { token, row } = await createConnector(label, { id: who.profile.id, email: who.profile.email ?? null });
    const origin = new URL(request.url).origin;
    return NextResponse.json({ connector: row, url: `${origin}/api/hq?key=${token}` });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not create the connector.' }, { status: 500 });
  }
}

// DELETE ?id= → revokes a link. It stops working at once.
export async function DELETE(request: Request) {
  const who = await owner();
  if (who.error) return who.error;
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Unknown connector.' }, { status: 400 });
  try {
    await revokeConnector(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not revoke the connector.' }, { status: 500 });
  }
}
