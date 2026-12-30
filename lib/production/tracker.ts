// The Operating tracker: what each person did and how long they worked, by
// location. Photos taken and condition reports written come from production
// (Connecteam forms, copied hourly); hours come from the Connecteam time clocks
// (copied hourly). Pure functions, so the counting can be tested offline.

import { canonicalPerson } from './personName.ts';

export interface TrackerProd { location: string; staff_name: string | null; service_type: string | null; day?: string }
export interface TrackerClock { name: string; hours: number; day?: string }

export interface TrackerPerson {
  name: string;
  photos: number;     // photo packages taken (7 standard and 15+3), retakes not included
  retakes: number;
  crs: number;        // condition reports written
  hours: number;
  /** Units (photos + condition reports) per hour worked; null with no hours. */
  perHour: number | null;
}

export interface TrackerLocation {
  location: string;
  photos: number;
  retakes: number;
  crs: number;
  hours: number;
  people: TrackerPerson[];
}

export const NO_LOCATION = 'Hours only (no production in this period)';

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildTracker(production: TrackerProd[], clock: TrackerClock[]): TrackerLocation[] {
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const people = new Map<string, TrackerPerson>();
  const where = new Map<string, Map<string, number>>(); // person -> location -> entries
  const person = (name: string): TrackerPerson => {
    let p = people.get(name);
    if (!p) { p = { name, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null }; people.set(name, p); }
    return p;
  };

  for (const r of production) {
    const s = (r.service_type ?? '').toLowerCase();
    const kind = s.startsWith('retake') ? 'retake' : s.startsWith('condition report') ? 'cr' : s.includes('photo') ? 'photo' : null;
    if (!kind) continue;
    const name = canonicalPerson(r.staff_name, roster).name;
    const p = person(name);
    if (kind === 'retake') p.retakes++; else if (kind === 'cr') p.crs++; else p.photos++;
    const w = where.get(name) ?? new Map<string, number>();
    w.set(r.location, (w.get(r.location) ?? 0) + 1);
    where.set(name, w);
  }
  for (const c of clock) {
    if (!(c.hours > 0)) continue;
    person(canonicalPerson(c.name, roster).name).hours += c.hours;
  }

  const byLoc = new Map<string, TrackerPerson[]>();
  for (const p of people.values()) {
    p.hours = r2(p.hours);
    p.perHour = p.hours > 0 ? r2((p.photos + p.crs) / p.hours) : null;
    const w = where.get(p.name);
    const loc = w ? [...w].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0] : NO_LOCATION;
    byLoc.set(loc, [...(byLoc.get(loc) ?? []), p]);
  }
  return [...byLoc]
    .map(([location, ps]) => ({
      location,
      photos: ps.reduce((t, p) => t + p.photos, 0),
      retakes: ps.reduce((t, p) => t + p.retakes, 0),
      crs: ps.reduce((t, p) => t + p.crs, 0),
      hours: r2(ps.reduce((t, p) => t + p.hours, 0)),
      people: ps.sort((a, b) => b.photos + b.crs - (a.photos + a.crs) || b.hours - a.hours || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => (a.location === NO_LOCATION ? 1 : b.location === NO_LOCATION ? -1 : b.photos + b.crs - (a.photos + a.crs)));
}


// ---- Day by day and week by week ---------------------------------------------

export interface TrackerBucket { key: string; label: string; photos: number; retakes: number; crs: number; hours: number; perHour: number | null }

/** The Thursday that starts the pay week (Thursday to Wednesday) containing a day. */
export function payWeekStart(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const back = (new Date(t).getUTCDay() - 4 + 7) % 7;
  return new Date(t - back * 86400_000).toISOString().slice(0, 10);
}

const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

/** Totals per day or per pay week, newest first. Rows without a day are left out. */
export function buildBuckets(production: TrackerProd[], clock: TrackerClock[], unit: 'day' | 'week'): TrackerBucket[] {
  const map = new Map<string, TrackerBucket>();
  const at = (day: string): TrackerBucket => {
    const key = unit === 'day' ? day : payWeekStart(day);
    let b = map.get(key);
    if (!b) {
      const label = unit === 'day'
        ? fmtDay(key, { weekday: 'short', month: 'short', day: 'numeric' })
        : `${fmtDay(key, { month: 'short', day: 'numeric' })} – ${fmtDay(new Date(Date.parse(`${key}T00:00:00Z`) + 6 * 86400_000).toISOString().slice(0, 10), { month: 'short', day: 'numeric' })}`;
      b = { key, label, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null };
      map.set(key, b);
    }
    return b;
  };
  for (const r of production) {
    if (!r.day) continue;
    const s = (r.service_type ?? '').toLowerCase();
    const b = at(r.day);
    if (s.startsWith('retake')) b.retakes++;
    else if (s.startsWith('condition report')) b.crs++;
    else if (s.includes('photo')) b.photos++;
  }
  for (const c of clock) if (c.day && c.hours > 0) at(c.day).hours += c.hours;
  return [...map.values()]
    .map((b) => ({ ...b, hours: r2(b.hours), perHour: b.hours > 0 ? r2((b.photos + b.crs) / b.hours) : null }))
    .sort((a, b) => b.key.localeCompare(a.key));
}
