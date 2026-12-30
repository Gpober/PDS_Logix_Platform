import { readProduction } from './source';
import { readTimeClocks } from '@/lib/connecteam/timeclock';
import { buildTracker, type TrackerClock, type TrackerLocation } from './tracker';

export type TrackerResult =
  | { status: 'error'; message: string }
  | { status: 'ok'; locations: TrackerLocation[]; productionLabel: string; hoursNote: string | null };

/**
 * Photos, condition reports and hours per person and location for a window.
 * Both sides are read from Connecteam as they stand: production through the
 * same source layer as every other production number (live for recent windows),
 * hours from the same time-clock read the pay page uses. Nothing extra is stored.
 */
export async function getTracker(range: { from: string; to: string }): Promise<TrackerResult> {
  const [prod, clocks] = await Promise.all([
    readProduction({ from: range.from, to: range.to }),
    readTimeClocks(range.from, range.to),
  ]);
  const clock: TrackerClock[] = [];
  let hoursNote: string | null = null;
  if (!clocks.ok) hoursNote = `Hours aren’t available right now: ${clocks.message ?? 'the time clocks could not be read.'}`;
  else {
    for (const [userId, days] of clocks.byUser) {
      const name = clocks.names.get(userId) ?? `Connecteam user ${userId}`;
      for (const d of days) clock.push({ name, hours: d.hours });
    }
    if (!clock.length) hoursNote = 'No clocked hours in this window yet.';
  }
  return {
    status: 'ok',
    locations: buildTracker(prod.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type })), clock),
    productionLabel: prod.label,
    hoursNote,
  };
}
