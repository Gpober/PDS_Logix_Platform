// The Operating tracker: what each person did and how long they worked, by
// location. Photos taken and condition reports written come from production
// (Connecteam forms, copied hourly); hours come from the Connecteam time clocks
// (copied hourly). Pure functions, so the counting can be tested offline.

import { canonicalPerson } from './personName.ts';

export interface TrackerProd { location: string; staff_name: string | null; service_type: string | null; day?: string }
export interface TrackerClock { name: string; hours: number; day?: string }
/** What a person is paid: per piece, per hour, or both. Names are the Team page's. */
export interface TrackerRate { name: string; unit: number | null; hourly: number | null; title?: string | null }

export interface TrackerPerson {
  name: string;
  photos: number;     // photo packages taken (7 standard and 15+3), retakes not included
  retakes: number;
  crs: number;        // condition reports written
  hours: number;
  /** Units (photos + condition reports) per hour worked; null with no hours. */
  perHour: number | null;
  /** "$16.00/pc", "$16.00/hr", or both; null when no rate is set. */
  rate: string | null;
  /** Every entry x piece rate + hours x hourly rate, the way the Pay page figures it; null with no rate. */
  pay: number | null;
  department: Department;
}

export type Department = 'Photography' | 'Condition Reports' | 'Detailing' | 'Other';
export interface TrackerDept { name: Department; photos: number; retakes: number; crs: number; hours: number; perHour: number | null; pay: number; people: TrackerPerson[] }

export interface TrackerLocation {
  location: string;
  photos: number;
  retakes: number;
  crs: number;
  hours: number;
  pay: number;
  perHour: number | null;
  /** The same people, grouped by department (Photography, Condition Reports), each with its totals. */
  departments: TrackerDept[];
  people: TrackerPerson[];
}

export const NO_LOCATION = 'Hours only (no production in this period)';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The work they did decides it; with no entries yet, their job title on the Team page does. */
export function departmentOf(p: { photos: number; retakes: number; crs: number }, rate?: TrackerRate): Department {
  if (p.crs + p.photos + p.retakes > 0) return p.crs > p.photos + p.retakes ? 'Condition Reports' : 'Photography';
  const title = (rate?.title ?? '').toLowerCase();
  if (title.includes('detail')) return 'Detailing';
  if (title.includes('inspector') && !title.includes('photo')) return 'Condition Reports';
  return rate?.hourly || title.includes('photo') ? 'Photography' : 'Other';
}

export function sumDept(name: Department, ps: TrackerPerson[]): TrackerDept {
  const photos = ps.reduce((t, p) => t + p.photos, 0), crs = ps.reduce((t, p) => t + p.crs, 0), hours = r2(ps.reduce((t, p) => t + p.hours, 0));
  return {
    name, photos, crs, hours,
    retakes: ps.reduce((t, p) => t + p.retakes, 0),
    perHour: hours > 0 ? r2((photos + crs) / hours) : null,
    pay: r2(ps.reduce((t, p) => t + (p.pay ?? 0), 0)),
    people: ps,
  };
}
const DEPTS: Department[] = ['Photography', 'Condition Reports', 'Detailing', 'Other'];
export function byDepartment(ps: TrackerPerson[]): TrackerDept[] {
  return DEPTS.map((d) => sumDept(d, ps.filter((p) => p.department === d))).filter((d) => d.people.length > 0);
}

const money = (n: number) => `$${n.toFixed(2)}`;
export function rateLabel(r: TrackerRate | undefined): string | null {
  if (!r) return null;
  const parts = [r.unit ? `${money(r.unit)}/pc` : '', r.hourly ? `${money(r.hourly)}/hr` : ''].filter(Boolean);
  return parts.length ? parts.join(' + ') : null;
}

/** Looks a person up by the name production uses, tolerating the Team page spelling it differently. */
function rateLookup(rates: TrackerRate[]) {
  const names = rates.map((r) => r.name);
  const byName = new Map(rates.map((r) => [r.name, r]));
  return (person: string): TrackerRate | undefined => byName.get(person) ?? byName.get(canonicalPerson(person, names).name);
}

export function buildTracker(production: TrackerProd[], clock: TrackerClock[], rates: TrackerRate[] = []): TrackerLocation[] {
  const rateOf = rateLookup(rates);
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const people = new Map<string, TrackerPerson>();
  const where = new Map<string, Map<string, number>>(); // person -> location -> entries
  const person = (name: string): TrackerPerson => {
    let p = people.get(name);
    if (!p) { p = { name, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null, rate: null, pay: null, department: 'Other' }; people.set(name, p); }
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
    const rate = rateOf(p.name);
    p.rate = rateLabel(rate);
    // A person's department is the work they mostly did; hourly people with no entries are photographers.
    p.department = departmentOf(p, rate);
    p.pay = rate && (rate.unit || rate.hourly) ? r2((p.photos + p.retakes + p.crs) * (rate.unit ?? 0) + p.hours * (rate.hourly ?? 0)) : null;
    const w = where.get(p.name);
    const loc = w ? [...w].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0] : NO_LOCATION;
    byLoc.set(loc, [...(byLoc.get(loc) ?? []), p]);
  }
  const bySize = (a: TrackerPerson, b: TrackerPerson) => b.photos + b.crs - (a.photos + a.crs) || b.hours - a.hours || a.name.localeCompare(b.name);
  return [...byLoc]
    .map(([location, list]) => {
      const ps = [...list].sort(bySize);
      const all = sumDept('Other', ps);
      return {
        location,
        photos: all.photos, retakes: all.retakes, crs: all.crs, hours: all.hours, pay: all.pay, perHour: all.perHour,
        departments: byDepartment(ps),
        people: ps,
      };
    })
    .sort((a, b) => (a.location === NO_LOCATION ? 1 : b.location === NO_LOCATION ? -1 : b.photos + b.crs - (a.photos + a.crs)));
}


// ---- Day by day and week by week ---------------------------------------------

export interface TrackerBucket { key: string; label: string; photos: number; retakes: number; crs: number; hours: number; perHour: number | null; pay: number }

/** The Thursday that starts the pay week (Thursday to Wednesday) containing a day. */
export function payWeekStart(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const back = (new Date(t).getUTCDay() - 4 + 7) % 7;
  return new Date(t - back * 86400_000).toISOString().slice(0, 10);
}

const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

/** Totals per day or per pay week, newest first. Rows without a day are left out. */
export function buildBuckets(production: TrackerProd[], clock: TrackerClock[], unit: 'day' | 'week', rates: TrackerRate[] = []): TrackerBucket[] {
  const rateOf = rateLookup(rates);
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const map = new Map<string, TrackerBucket>();
  const at = (day: string): TrackerBucket => {
    const key = unit === 'day' ? day : payWeekStart(day);
    let b = map.get(key);
    if (!b) {
      const label = unit === 'day'
        ? fmtDay(key, { weekday: 'short', month: 'short', day: 'numeric' })
        : `${fmtDay(key, { month: 'short', day: 'numeric' })} – ${fmtDay(new Date(Date.parse(`${key}T00:00:00Z`) + 6 * 86400_000).toISOString().slice(0, 10), { month: 'short', day: 'numeric' })}`;
      b = { key, label, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null, pay: 0 };
      map.set(key, b);
    }
    return b;
  };
  for (const r of production) {
    if (!r.day) continue;
    const s = (r.service_type ?? '').toLowerCase();
    const b = at(r.day);
    const kind = s.startsWith('retake') ? 'retake' : s.startsWith('condition report') ? 'cr' : s.includes('photo') ? 'photo' : null;
    if (!kind) continue;
    if (kind === 'retake') b.retakes++; else if (kind === 'cr') b.crs++; else b.photos++;
    b.pay += rateOf(canonicalPerson(r.staff_name, roster).name)?.unit ?? 0;
  }
  for (const c of clock) {
    if (!c.day || !(c.hours > 0)) continue;
    const b = at(c.day);
    b.hours += c.hours;
    b.pay += c.hours * (rateOf(canonicalPerson(c.name, roster).name)?.hourly ?? 0);
  }
  return [...map.values()]
    .map((b) => ({ ...b, hours: r2(b.hours), pay: r2(b.pay), perHour: b.hours > 0 ? r2((b.photos + b.crs) / b.hours) : null }))
    .sort((a, b) => b.key.localeCompare(a.key));
}
