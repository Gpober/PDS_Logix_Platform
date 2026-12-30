// Connecteam time clocks -> clock_days. Hours worked per person per day, kept
// current hourly so the Operating page can sit hours next to units produced.
// Upserts on (clock_user_id, work_date), so re-running a window repairs it.

import { createServiceSupabase } from '@/lib/supabase/service';
import { readTimeClocks, matchStaffToClock } from './timeclock';

export interface ClockSyncResult { ok: boolean; range: { from: string; to: string }; people: number; days: number; upserted: number; error?: string }

export async function syncClockDays(opts: { from: string; to: string; dryRun?: boolean }): Promise<ClockSyncResult> {
  const range = { from: opts.from, to: opts.to };
  const read = await readTimeClocks(opts.from, opts.to);
  if (!read.ok) return { ok: false, range, people: 0, days: 0, upserted: 0, error: read.message ?? 'The time clocks could not be read.' };

  const db = createServiceSupabase();
  const { data: staff } = await db.from('staff').select('id, name');
  const staffByClock = new Map<string, string>();
  for (const [staffId, clockId] of matchStaffToClock((staff ?? []) as { id: string; name: string | null }[], read.names)) staffByClock.set(clockId, staffId);

  const rows: Record<string, unknown>[] = [];
  for (const [userId, days] of read.byUser) {
    for (const d of days) {
      const ins = d.punches.map((p) => p.in).sort();
      const outs = d.punches.map((p) => p.out).filter((o): o is string => Boolean(o)).sort();
      rows.push({
        clock_user_id: userId,
        work_date: d.date,
        staff_id: staffByClock.get(userId) ?? null,
        name: read.names.get(userId) ?? `Connecteam user ${userId}`,
        hours: d.hours,
        first_in: ins[0] ?? null,
        last_out: outs[outs.length - 1] ?? null,
        synced_at: new Date().toISOString(),
      });
    }
  }
  const out = { ok: true, range, people: read.byUser.size, days: rows.length, upserted: 0 };
  if (opts.dryRun || rows.length === 0) return out;
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from('clock_days').upsert(rows.slice(i, i + 500), { onConflict: 'clock_user_id,work_date' });
    if (error) return { ...out, ok: false, error: error.message };
    out.upserted += rows.slice(i, i + 500).length;
  }
  return out;
}
