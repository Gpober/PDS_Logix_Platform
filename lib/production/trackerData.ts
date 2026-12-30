import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { readProduction } from './source';
import { buildTracker, type TrackerClock, type TrackerLocation } from './tracker';

export type TrackerResult =
  | { status: 'error'; message: string }
  | { status: 'ok'; locations: TrackerLocation[]; productionLabel: string; hoursNote: string | null; syncedAt: string | null };

/** Photos, condition reports and hours per person and location for a window. Both sides are the hourly copies of Connecteam. */
export async function getTracker(range: { from: string; to: string }): Promise<TrackerResult> {
  const prod = await readProduction({ from: range.from, to: range.to, prefer: 'stored' });
  let clock: TrackerClock[] = [];
  let hoursNote: string | null = null;
  let syncedAt: string | null = null;
  if (!serviceConfigured()) {
    hoursNote = 'Hours are not available: the database key is not set.';
  } else {
    const { data, error } = await createServiceSupabase().from('clock_days').select('name, hours, synced_at').gte('work_date', range.from).lte('work_date', range.to);
    if (error) hoursNote = /clock_days/.test(error.message) ? 'Hours are not loading yet: the clock_days table has not been created.' : `Hours could not be read: ${error.message}`;
    else {
      clock = (data ?? []).map((r: { name: string; hours: number | string }) => ({ name: r.name, hours: Number(r.hours) }));
      syncedAt = (data ?? []).reduce((m: string | null, r: { synced_at: string }) => (!m || r.synced_at > m ? r.synced_at : m), null);
      if (!clock.length) hoursNote = 'No clocked hours in this window yet.';
    }
  }
  return {
    status: 'ok',
    locations: buildTracker(prod.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type })), clock),
    productionLabel: prod.label,
    hoursNote,
    syncedAt,
  };
}
