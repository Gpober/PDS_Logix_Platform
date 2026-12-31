import { cache } from 'react';
import { connecteamConfigured, getUsersMap, norm } from './client';

// Hours worked, from the Connecteam time clocks the crew actually punches
// (Payroll A and Payroll B). The site's own time clock is not what the crew
// uses, so pay hours come from here. Read-only.
//
//   clocks:    GET /time-clock/v1/time-clocks
//   timesheet: GET /time-clock/v1/time-clocks/{id}/timesheet?startDate&endDate
//              -> users[].dailyRecords[]: { date, dailyTotalWorkHours, records[] }
//
// dailyTotalWorkHours is Connecteam's own paid-hours figure for the day (unpaid
// breaks already taken out). It is the figure PDS payroll is run from.

const BASE = 'https://api.connecteam.com';

export interface Punch {
  in: string;            // ISO time
  out: string | null;    // null while still clocked in
  timezone: string;
  address: string | null;
}

export interface ClockDay {
  date: string;          // YYYY-MM-DD, the clock's own working day
  hours: number;         // paid hours for the day
  punches: Punch[];
}

export interface ClockRead {
  ok: boolean;
  message?: string;
  /** Connecteam userId -> that person's days in the window. */
  byUser: Map<string, ClockDay[]>;
  /** Connecteam userId -> "First Last". */
  names: Map<string, string>;
}

async function get(path: string): Promise<{ json: any; error?: string }> {
  const key = process.env.CONNECTEAM_API_KEY;
  if (!key) return { json: null, error: 'Connecteam is not connected.' };
  try {
    const res = await fetch(`${BASE}${path}`, { headers: { 'X-API-Key': key, accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return { json: null, error: `Connecteam answered ${res.status}.` };
    return { json: await res.json() };
  } catch (e) {
    return { json: null, error: e instanceof Error && e.name === 'TimeoutError' ? 'Connecteam took too long to answer.' : 'Connecteam could not be reached.' };
  }
}

const iso = (ts: unknown): string | null => (typeof ts === 'number' && ts > 0 ? new Date(ts * 1000).toISOString() : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every person's clocked days between two dates (inclusive). One read per page render. */
// A short memory of recent reads, so going from the pay list to a person and
// back does not wait on Connecteam every time. Failed reads are never kept.
const recent = new Map<string, { at: number; read: Promise<ClockRead> }>();
const KEEP_MS = 60_000;

export const readTimeClocks = cache((from: string, to: string): Promise<ClockRead> => {
  const k = `${from}|${to}`;
  const hit = recent.get(k);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.read;
  const read = readTimeClocksNow(from, to);
  recent.set(k, { at: Date.now(), read });
  read.then((r) => { if (!r.ok) recent.delete(k); }, () => recent.delete(k));
  if (recent.size > 40) for (const [key, v] of recent) if (Date.now() - v.at >= KEEP_MS) recent.delete(key);
  return read;
});

// The list of time clocks and the people list do not depend on the dates, and
// each pay page reads two periods, so they used to be fetched (the people list a
// page at a time) once per period on every render. They change rarely: keep a
// good answer for ten minutes, never a failed one, and share one in-flight read.
const SLOW_KEEP_MS = 10 * 60_000;
const slow = new Map<string, { at: number; read: Promise<unknown> }>();
function keepFor<T>(key: string, ok: (v: T) => boolean, read: () => Promise<T>): Promise<T> {
  const hit = slow.get(key);
  if (hit && Date.now() - hit.at < SLOW_KEEP_MS) return hit.read as Promise<T>;
  const p = read();
  slow.set(key, { at: Date.now(), read: p });
  p.then((v) => { if (!ok(v)) slow.delete(key); }, () => slow.delete(key));
  return p;
}

async function readTimeClocksNow(from: string, to: string): Promise<ClockRead> {
  const empty = { byUser: new Map<string, ClockDay[]>(), names: new Map<string, string>() };
  if (!connecteamConfigured()) return { ok: false, message: 'Connecteam is not connected.', ...empty };

  // Both start together; the timesheets need the clock list, the names do not.
  const namesRead = keepFor('users', (m: Map<string, string>) => m.size > 0, () => getUsersMap().catch(() => new Map<string, string>()));
  const clocks = await keepFor('clocks', (c: { json: any; error?: string }) => !c.error, () => get('/time-clock/v1/time-clocks'));
  if (clocks.error) return { ok: false, message: clocks.error, ...empty };
  const ids = ((clocks.json?.data?.timeClocks ?? []) as { id: number; isArchived?: boolean }[]).filter((c) => !c.isArchived).map((c) => c.id);
  if (!ids.length) return { ok: false, message: 'No active time clock was found in Connecteam.', ...empty };

  const [names, ...sheets] = await Promise.all([
    namesRead,
    ...ids.map((id) => get(`/time-clock/v1/time-clocks/${id}/timesheet?startDate=${from}&endDate=${to}`)),
  ]);
  const failed = sheets.find((s) => s.error);
  if (failed) return { ok: false, message: failed.error, ...empty };

  const byUser = new Map<string, Map<string, ClockDay>>();
  for (const sheet of sheets) {
    for (const u of (sheet.json?.data?.users ?? []) as any[]) {
      const id = String(u.userId ?? '');
      if (!id) continue;
      const days = byUser.get(id) ?? new Map<string, ClockDay>();
      for (const d of (u.dailyRecords ?? []) as any[]) {
        const date = String(d.date ?? '').slice(0, 10);
        if (!date || date < from || date > to) continue;
        const punches: Punch[] = ((d.records ?? []) as any[])
          .map((r) => ({ in: iso(r.start?.timestamp), out: iso(r.end?.timestamp), timezone: String(r.start?.timezone ?? 'America/Chicago'), address: r.start?.locationData?.address ? norm(r.start.locationData.address) : null }))
          .filter((p): p is Punch => Boolean(p.in))
          .sort((a, b) => a.in.localeCompare(b.in));
        const hours = round2(Number(d.dailyTotalWorkHours ?? 0));
        if (hours <= 0 && punches.length === 0) continue;
        const day = days.get(date) ?? { date, hours: 0, punches: [] };
        day.hours = round2(day.hours + hours);
        day.punches.push(...punches);
        days.set(date, day);
      }
      byUser.set(id, days);
    }
  }
  return {
    ok: true,
    names,
    byUser: new Map([...byUser].map(([id, days]) => [id, [...days.values()].sort((a, b) => a.date.localeCompare(b.date))])),
  };
}

const key = (s: string) => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Match site staff to Connecteam people by name. Exact name first; otherwise the
 * same first and last word (a middle name on one side), and only when exactly one
 * Connecteam person fits. Anyone left unmatched simply shows no clock hours.
 */
export function matchStaffToClock(staff: { id: string; name: string | null }[], names: Map<string, string>): Map<string, string> {
  const exact = new Map<string, string[]>();
  const ends = new Map<string, string[]>();
  const endsOf = (n: string) => { const w = key(n).split(' ').filter(Boolean); return w.length ? `${w[0]}|${w[w.length - 1]}` : ''; };
  for (const [id, name] of names) {
    const k = key(name); if (!k) continue;
    exact.set(k, [...(exact.get(k) ?? []), id]);
    ends.set(endsOf(name), [...(ends.get(endsOf(name)) ?? []), id]);
  }
  const out = new Map<string, string>();
  for (const s of staff) {
    if (!s.name) continue;
    const a = exact.get(key(s.name));
    const hit = a?.length === 1 ? a[0] : (ends.get(endsOf(s.name)) ?? []).length === 1 ? ends.get(endsOf(s.name))![0] : null;
    if (hit) out.set(s.id, hit);
  }
  return out;
}
