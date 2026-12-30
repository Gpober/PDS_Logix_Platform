import { NextResponse } from 'next/server';
import { syncClockDays } from '@/lib/connecteam/clockSync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Hourly Connecteam time clocks -> clock_days (hours worked per person per day).
// Same auth as the production sync: Vercel sends `Authorization: Bearer $CRON_SECRET`;
// for manual calls pass ?key=$CRON_SECRET. ?days=N sets the window (default 3),
// ?dryRun=1 reads and maps without writing.

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authed = req.headers.get('authorization') === `Bearer ${secret}` || url.searchParams.get('key') === secret;
    if (!authed) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const to = url.searchParams.get('to') || ymd(new Date());
  const daysRaw = Number(url.searchParams.get('days'));
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(Math.trunc(daysRaw), 45) : 3;
  const from = url.searchParams.get('from') || ymd(new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * 86400_000));
  try {
    const result = await syncClockDays({ from, to, dryRun: url.searchParams.get('dryRun') === '1' });
    console.log(`[clock-sync] ${from}..${to} people=${result.people} days=${result.days} upserted=${result.upserted}${result.error ? ` error=${result.error}` : ''}`);
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (e) {
    console.error('[clock-sync] failed', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'sync failed' }, { status: 500 });
  }
}
