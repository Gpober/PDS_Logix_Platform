// The Operating tracker: what each person did and how long they worked, by
// location. Photos taken and condition reports written come from production
// (Connecteam forms, copied hourly); hours come from the Connecteam time clocks
// (copied hourly). Pure functions, so the counting can be tested offline.

import { canonicalPerson } from './personName.ts';
import { rateFor, serviceKind } from './operating.ts';

export interface TrackerProd { location: string; staff_name: string | null; service_type: string | null; day?: string }
export interface TrackerClock { name: string; hours: number; day?: string }
/** What a person is paid: per piece, per hour, or both. Names are the Team page's. */
export interface TrackerRate { name: string; unit: number | null; hourly: number | null; title?: string | null; /** Fixed pay per check (one pay period). */ salary?: number | null }
/** The days being shown and how many days one check covers, so a salary can be spread by the day. */
export interface TrackerWindow { from: string; to: string; periodDays: number }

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
  /** Every entry x piece rate + hours x hourly rate (+ a salary by the day), the way the Pay page figures it; null with no rate. */
  pay: number | null;
  /** What they earn the company: units at the rate billed to Manheim. Retakes and detailing bring in nothing here. */
  revenue: number;
  /** Revenue less pay; null for detailing and anyone not billed per unit, whose revenue is not counted here. */
  net: number | null;
  department: Department;
}

export type Department = 'Photography' | 'Condition Reports' | 'Detailing' | 'Other';
export interface TrackerDept { name: Department; photos: number; retakes: number; crs: number; hours: number; perHour: number | null; pay: number; revenue: number; net: number; people: TrackerPerson[] }

export interface TrackerLocation {
  location: string;
  photos: number;
  retakes: number;
  crs: number;
  hours: number;
  pay: number;
  revenue: number;
  net: number;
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
    revenue: r2(ps.reduce((t, p) => t + p.revenue, 0)),
    net: r2(ps.reduce((t, p) => t + (p.net ?? 0), 0)),
    people: ps,
  };
}
const DEPTS: Department[] = ['Photography', 'Condition Reports', 'Detailing', 'Other'];
export function byDepartment(ps: TrackerPerson[]): TrackerDept[] {
  return DEPTS.map((d) => sumDept(d, ps.filter((p) => p.department === d))).filter((d) => d.people.length > 0);
}

/** Revenue one entry brings in: its units at the rate Manheim is billed, by the location it was done at. */
export function revenueOf(service: string | null, location: string): number {
  const k = serviceKind(service);
  if (!k || k === 'retake') return 0;
  return k.weight * (rateFor(location, k.department) ?? 0);
}

const dayCount = (w: TrackerWindow) => Math.max(0, Math.round((Date.parse(`${w.to}T00:00:00Z`) - Date.parse(`${w.from}T00:00:00Z`)) / 86400_000) + 1);
/** What a salary adds for the whole window: spread evenly across the days of a pay period. */
const salaryFor = (r: TrackerRate | undefined, w?: TrackerWindow) => (r?.salary && w ? (r.salary * dayCount(w)) / w.periodDays : 0);
const isDetailer = (r: TrackerRate) => (r.title ?? '').toLowerCase().includes('detail');
const billed = (d: Department) => d === 'Photography' || d === 'Condition Reports';

const money = (n: number) => `$${n.toFixed(2)}`;
export function rateLabel(r: TrackerRate | undefined): string | null {
  if (!r) return null;
  const parts = [r.unit ? `${money(r.unit)}/pc` : '', r.hourly ? `${money(r.hourly)}/hr` : '', r.salary ? `${money(r.salary).replace(/\.00$/, '')}/check` : ''].filter(Boolean);
  return parts.length ? parts.join(' + ') : null;
}

/** Looks a person up by the name production uses, tolerating the Team page spelling it differently. */
function rateLookup(rates: TrackerRate[]) {
  const names = rates.map((r) => r.name);
  const byName = new Map(rates.map((r) => [r.name, r]));
  return (person: string): TrackerRate | undefined => byName.get(person) ?? byName.get(canonicalPerson(person, names).name);
}

export function buildTracker(production: TrackerProd[], clock: TrackerClock[], rates: TrackerRate[] = [], window?: TrackerWindow): TrackerLocation[] {
  const rateOf = rateLookup(rates);
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const people = new Map<string, TrackerPerson>();
  const where = new Map<string, Map<string, number>>(); // person -> location -> entries
  const person = (name: string): TrackerPerson => {
    let p = people.get(name);
    if (!p) { p = { name, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null, rate: null, pay: null, revenue: 0, net: null, department: 'Other' }; people.set(name, p); }
    return p;
  };

  for (const r of production) {
    const s = (r.service_type ?? '').toLowerCase();
    const kind = s.startsWith('retake') ? 'retake' : s.startsWith('condition report') ? 'cr' : s.includes('photo') ? 'photo' : null;
    if (!kind) continue;
    const name = canonicalPerson(r.staff_name, roster).name;
    const p = person(name);
    if (kind === 'retake') p.retakes++; else if (kind === 'cr') p.crs++; else p.photos++;
    p.revenue += revenueOf(r.service_type, r.location);
    const w = where.get(name) ?? new Map<string, number>();
    w.set(r.location, (w.get(r.location) ?? 0) + 1);
    where.set(name, w);
  }
  for (const c of clock) {
    if (!(c.hours > 0)) continue;
    person(canonicalPerson(c.name, roster).name).hours += c.hours;
  }
  // Salaried detailers are paid whether or not they clocked or logged anything.
  if (window) for (const r of rates) if (r.salary && isDetailer(r)) person(r.name);

  const byLoc = new Map<string, TrackerPerson[]>();
  for (const p of people.values()) {
    p.hours = r2(p.hours);
    p.perHour = p.hours > 0 ? r2((p.photos + p.crs) / p.hours) : null;
    const rate = rateOf(p.name);
    p.rate = rateLabel(rate);
    // A person's department is the work they mostly did; hourly people with no entries are photographers.
    p.department = departmentOf(p, rate);
    p.pay = rate && (rate.unit || rate.hourly || rate.salary) ? r2((p.photos + p.retakes + p.crs) * (rate.unit ?? 0) + p.hours * (rate.hourly ?? 0) + salaryFor(rate, window)) : null;
    p.revenue = r2(p.revenue);
    p.net = billed(p.department) ? r2(p.revenue - (p.pay ?? 0)) : null;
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
        photos: all.photos, retakes: all.retakes, crs: all.crs, hours: all.hours, pay: all.pay, revenue: all.revenue, net: all.net, perHour: all.perHour,
        departments: byDepartment(ps),
        people: ps,
      };
    })
    .sort((a, b) => (a.location === NO_LOCATION ? 1 : b.location === NO_LOCATION ? -1 : b.photos + b.crs - (a.photos + a.crs)));
}


// ---- Day by day and week by week ---------------------------------------------

export interface TrackerBucket { key: string; label: string; photos: number; retakes: number; crs: number; hours: number; perHour: number | null; pay: number; revenue: number; net: number }

/** The Thursday that starts the pay week (Thursday to Wednesday) containing a day. */
export function payWeekStart(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const back = (new Date(t).getUTCDay() - 4 + 7) % 7;
  return new Date(t - back * 86400_000).toISOString().slice(0, 10);
}

const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

/** Totals per day or per pay week, newest first. Rows without a day are left out. */
export function buildBuckets(production: TrackerProd[], clock: TrackerClock[], unit: 'day' | 'week', rates: TrackerRate[] = [], window?: TrackerWindow): TrackerBucket[] {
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
      b = { key, label, photos: 0, retakes: 0, crs: 0, hours: 0, perHour: null, pay: 0, revenue: 0, net: 0 };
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
    b.revenue += revenueOf(r.service_type, r.location);
  }
  for (const c of clock) {
    if (!c.day || !(c.hours > 0)) continue;
    const b = at(c.day);
    b.hours += c.hours;
    b.pay += c.hours * (rateOf(canonicalPerson(c.name, roster).name)?.hourly ?? 0);
  }
  // Salaries accrue evenly by the calendar day, for people who worked in the window and for salaried detailers.
  if (window) {
    const worked = new Set([...production.map((r) => canonicalPerson(r.staff_name, roster).name), ...clock.filter((c) => c.hours > 0).map((c) => canonicalPerson(c.name, roster).name)]);
    const daily = rates.filter((r) => r.salary && (worked.has(canonicalPerson(r.name, roster).name) || worked.has(r.name) || isDetailer(r))).reduce((t, r) => t + (r.salary ?? 0) / window.periodDays, 0);
    if (daily) for (let d = window.from; d <= window.to; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)) at(d).pay += daily;
  }
  return [...map.values()]
    .map((b) => ({ ...b, hours: r2(b.hours), pay: r2(b.pay), revenue: r2(b.revenue), net: r2(b.revenue - b.pay), perHour: b.hours > 0 ? r2((b.photos + b.crs) / b.hours) : null }))
    .sort((a, b) => b.key.localeCompare(a.key));
}


// ---- One person ---------------------------------------------------------------

export interface PersonDetail {
  name: string;
  department: Department;
  rate: string | null;
  totals: { photos: number; retakes: number; crs: number; hours: number; perHour: number | null; revenue: number; pay: number; net: number };
  days: TrackerBucket[];
  byLocation: { location: string; photos: number; retakes: number; crs: number; revenue: number }[];
}

/** One person's days in the window: units, hours, what they earned the company, their pay and the net. */
export function buildPersonDetail(production: TrackerProd[], clock: TrackerClock[], rates: TrackerRate[], name: string, window?: TrackerWindow): PersonDetail {
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const isHim = (n: string | null) => canonicalPerson(n, roster).name === name;
  const mine = production.filter((r) => isHim(r.staff_name));
  const myClock = clock.filter((c) => isHim(c.name));
  const rate = rateLookup(rates)(name);
  const days = buildBuckets(mine, myClock, 'day', rate ? [{ ...rate, name }] : [], window);
  const [loc] = buildTracker(mine, myClock, rate ? [{ ...rate, name }] : [], window);
  const me = loc?.people.find((p) => p.name === name);
  const perLoc = new Map<string, { location: string; photos: number; retakes: number; crs: number; revenue: number }>();
  for (const r of mine) {
    const s = (r.service_type ?? '').toLowerCase();
    const kind = s.startsWith('retake') ? 'retakes' : s.startsWith('condition report') ? 'crs' : s.includes('photo') ? 'photos' : null;
    if (!kind) continue;
    const row = perLoc.get(r.location) ?? { location: r.location, photos: 0, retakes: 0, crs: 0, revenue: 0 };
    row[kind]++;
    row.revenue += revenueOf(r.service_type, r.location);
    perLoc.set(r.location, row);
  }
  const photos = me?.photos ?? 0, crs = me?.crs ?? 0, hours = me?.hours ?? 0;
  const revenue = me?.revenue ?? 0, pay = me?.pay ?? 0;
  return {
    name,
    department: me?.department ?? 'Other',
    rate: me?.rate ?? null,
    totals: { photos, retakes: me?.retakes ?? 0, crs, hours, perHour: hours > 0 ? r2((photos + crs) / hours) : null, revenue, pay, net: r2(revenue - pay) },
    days,
    byLocation: [...perLoc.values()].map((l) => ({ ...l, revenue: r2(l.revenue) })).sort((a, b) => b.photos + b.crs - (a.photos + a.crs)),
  };
}
