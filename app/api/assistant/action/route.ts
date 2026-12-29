import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { executeAction } from '@/lib/assistant/executeAction';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Executes a Zordon action ONLY after the human confirmed it in the UI. The
// model never reaches here — the browser posts the confirmed proposal. Owner/
// admin only. The work itself lives in lib/assistant/executeAction.
export async function POST(req: Request) {
  const profile = await getCurrentProfile();
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';
  if (!isOwner) return NextResponse.json({ ok: false, error: 'Owner/admin only.' }, { status: 403 });

  let body: { kind?: string; input?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 });
  }
  return executeAction(body.kind, body.input ?? {});
}
