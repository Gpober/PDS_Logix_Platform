import { readProduction, type ProductionRead } from './source';
import { readTimeClocks } from '@/lib/connecteam/timeclock';
import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { FIRST_PAYROLL_OF_MONTH_ONLY, PAY_PERIOD_DAYS } from '@/lib/crm/pay';
import { buildBuckets, buildPersonDetail, buildTracker, type PersonDetail, type TrackerBucket, type TrackerClock, type TrackerLocation, type TrackerProd, type TrackerRate } from './tracker';

export type TrackerResult =
  | { status: 'error'; message: string }
  | { status: 'ok'; locations: TrackerLocation[]; days: TrackerBucket[]; weeks: TrackerBucket[]; productionLabel: string; hoursNote: string | null; ratesNote: string | null };

const CHICAGO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The calendar day in Central time, which is how the crews and Manheim count a day. */
export const chicagoDay = (when: Date | string): string => CHICAGO.format(typeof when === 'string' ? new Date(when) : when);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/**
 * Photos, condition reports and hours per person and location for a window.
 *
 * Fast on purpose: every day before today comes from the stored copy of
 * Connecteam (one quick query), and only today is read live, so a month no
 * longer walks Connecteam's API page by page. Hours are the time-clock read the
 * Pay page uses.
 */
async function loadInputs(range: { from: string; to: string }) {
  const today = chicagoDay(new Date());
  const pastTo = range.to >= today ? addDays(today, -1) : range.to;
  const reads: Promise<ProductionRead>[] = [];
  if (range.from <= pastTo) reads.push(readProduction({ from: range.from, to: pastTo, prefer: 'stored' }));
  if (range.to >= today && range.from <= today) reads.push(readProduction({ from: today, to: today }));
  const [prod, clocks] = await Promise.all([Promise.all(reads), readTimeClocks(range.from, range.to)]);

  const production: TrackerProd[] = prod.flatMap((p) =>
    p.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type, day: r.submitted_at ? chicagoDay(r.submitted_at) : undefined })),
  ).filter((r) => !r.day || (r.day >= range.from && r.day <= range.to));

  const clock: TrackerClock[] = [];
  let hoursNote: string | null = null;
  if (!clocks.ok) hoursNote = `Hours aren’t available right now: ${clocks.message ?? 'the time clocks could not be read.'}`;
  else {
    for (const [userId, days] of clocks.byUser) {
      const name = clocks.names.get(userId) ?? `Connecteam user ${userId}`;
      for (const d of days) clock.push({ name, hours: d.hours, day: d.date });
    }
    if (!clock.length) hoursNote = 'No clocked hours in this window yet.';
  }

  // Pay rates are on the Team page: a piece rate, an hourly rate, or both.
  let rates: TrackerRate[] = [];
  let ratesNote: string | null = null;
  if (!serviceConfigured()) ratesNote = 'Rates and pay are not available: the database key is not set.';
  else {
    const { data, error } = await createServiceSupabase().from('staff').select('name, unit_rate, hourly_rate, title, salary_per_check').eq('is_active', true);
    if (error) ratesNote = `Rates and pay could not be read: ${error.message}`;
    else rates = ((data ?? []) as { name: string | null; unit_rate: number | null; hourly_rate: number | null; title: string | null; salary_per_check: number | null }[])
      .filter((s) => s.name)
      .map((s) => ({ name: s.name as string, unit: s.unit_rate != null ? Number(s.unit_rate) : null, hourly: s.hourly_rate != null ? Number(s.hourly_rate) : null, title: s.title,
        // The monthly I AM CFO fee is not crew pay, so it is left out here.
        salary: s.salary_per_check != null && !FIRST_PAYROLL_OF_MONTH_ONLY.includes(s.name as string) ? Number(s.salary_per_check) : null }));
  }
  const window = { from: range.from, to: range.to, periodDays: PAY_PERIOD_DAYS };
  const degraded = prod.find((p) => p.degraded);
  const productionLabel = prod.map((p) => p.label).join(' + ') + (degraded ? ' (today is from the copy: live was unavailable)' : '');
  return { production, clock, rates, window, productionLabel, hoursNote, ratesNote };
}

export async function getTracker(range: { from: string; to: string }): Promise<TrackerResult> {
  const i = await loadInputs(range);
  return {
    status: 'ok',
    locations: buildTracker(i.production, i.clock, i.rates, i.window),
    days: buildBuckets(i.production, i.clock, 'day', i.rates, i.window),
    weeks: buildBuckets(i.production, i.clock, 'week', i.rates, i.window),
    productionLabel: i.productionLabel,
    hoursNote: i.hoursNote,
    ratesNote: i.ratesNote,
  };
}

export type PersonResult = { status: 'ok'; detail: PersonDetail; productionLabel: string; hoursNote: string | null; ratesNote: string | null };
export async function getPersonDetail(range: { from: string; to: string }, name: string): Promise<PersonResult> {
  const i = await loadInputs(range);
  return { status: 'ok', detail: buildPersonDetail(i.production, i.clock, i.rates, name, i.window), productionLabel: i.productionLabel, hoursNote: i.hoursNote, ratesNote: i.ratesNote };
}
