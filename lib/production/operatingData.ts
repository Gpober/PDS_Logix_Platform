import { booksConfigured, getAccountDetail, type AccountLine } from '@/lib/integrations/pdsbooks';
import { readProduction } from './source';
import { buildOperating, type GlLine, type LocationRow, type ProdRow } from './operating';

export type OperatingResult =
  | { status: 'not_configured' }
  | { status: 'error'; message: string }
  | { status: 'ok'; from: string; to: string; locations: LocationRow[]; productionLabel: string; lineCounts: { revenue: number; labor: number } };

const toGl = (l: AccountLine): GlLine => ({ date: l.date, account: l.account, customer: l.name, memo: l.memo, klass: l.klass, debit: l.debit, credit: l.credit });

/** Revenue, labor and production for one window, read from the general ledger's own lines. */
export async function getOperating(range: { from: string; to: string }): Promise<OperatingResult> {
  if (!booksConfigured()) return { status: 'not_configured' };
  const CAP = 20000;
  const [rev, lab, prod] = await Promise.all([
    getAccountDetail(null, range, CAP, { types: ['Income'], norm: 'credit', title: 'Income' }),
    getAccountDetail('Contractors & Payroll', range, CAP, { norm: 'debit' }),
    readProduction({ from: range.from, to: range.to, prefer: 'stored' }),
  ]);
  if (rev.status === 'error') return { status: 'error', message: rev.message };
  if (lab.status === 'error') return { status: 'error', message: lab.message };
  if (rev.status !== 'ok' || lab.status !== 'ok') return { status: 'not_configured' };
  const production: ProdRow[] = prod.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type }));
  return {
    status: 'ok',
    ...range,
    locations: buildOperating({ revenue: rev.data.lines.map(toGl), labor: lab.data.lines.map(toGl), production }),
    productionLabel: prod.label,
    lineCounts: { revenue: rev.data.lineCount, labor: lab.data.lineCount },
  };
}


// ---- Payable per person, for one billing half --------------------------------
import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { canonicalPerson } from './personName';
import { crUnitsForHalf, payableUnits, type PayableRow } from './operating';

export interface HalfPayable {
  location: string;
  settled: boolean;
  rows: (PayableRow & { rate: number | null; settleUpDollars: number | null })[];
  settleUpUnits: number;
  settleUpDollars: number;
}

export type PayableResult =
  | { status: 'not_configured' }
  | { status: 'error'; message: string }
  | { status: 'ok'; from: string; to: string; locations: HalfPayable[]; productionLabel: string };

/** 1st–15th or 16th–end of a month: the same halves Manheim bills in. */
export function billingHalf(key: string): { from: string; to: string; label: string } | null {
  const m = key.match(/^(\d{4})-(0[1-9]|1[0-2])-([12])$/);
  if (!m) return null;
  const y = +m[1], mo = +m[2];
  const pad = (n: number) => String(n).padStart(2, '0');
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const first = m[3] === '1';
  return {
    from: `${y}-${pad(mo)}-${first ? '01' : '16'}`,
    to: `${y}-${pad(mo)}-${first ? '15' : pad(last)}`,
    label: `${new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })} · ${first ? '1st–15th' : `16th–${last}th`}`,
  };
}

export async function getPayable(range: { from: string; to: string }): Promise<PayableResult> {
  if (!booksConfigured()) return { status: 'not_configured' };
  const [rev, prod] = await Promise.all([
    getAccountDetail(null, range, 20000, { types: ['Income'], norm: 'credit', title: 'Income' }),
    readProduction({ from: range.from, to: range.to, prefer: 'stored' }),
  ]);
  if (rev.status === 'error') return { status: 'error', message: rev.message };
  if (rev.status !== 'ok') return { status: 'not_configured' };
  const revenue = rev.data.lines.map(toGl);
  const production: ProdRow[] = prod.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type }));

  // What each person is paid per piece (their own rate on the Team page).
  const rates = new Map<string, number>();
  if (serviceConfigured()) {
    const { data } = await createServiceSupabase().from('staff').select('name, unit_rate').not('unit_rate', 'is', null);
    for (const s of (data ?? []) as { name: string | null; unit_rate: number | null }[]) if (s.name && s.unit_rate) rates.set(s.name, Number(s.unit_rate));
  }
  const roster = [...new Set(production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];

  const locations: HalfPayable[] = [];
  for (const location of [...new Set(production.filter((p) => /manheim/i.test(p.location)).map((p) => p.location))].sort()) {
    const u = crUnitsForHalf({ revenue, production, location });
    if (u.recorded.size === 0 && !u.billed) continue;
    const rows = payableUnits(u.recorded, u.billed, roster).map((r) => {
      const rate = rates.get(canonicalPerson(r.name, roster).name) ?? rates.get(r.name) ?? null;
      return { ...r, rate, settleUpDollars: rate != null ? Math.round(r.settleUp * rate * 100) / 100 : null };
    });
    locations.push({
      location,
      settled: u.billed != null,
      rows,
      settleUpUnits: rows.reduce((t, r) => t + r.settleUp, 0),
      settleUpDollars: Math.round(rows.reduce((t, r) => t + (r.settleUpDollars ?? 0), 0) * 100) / 100,
    });
  }
  return { status: 'ok', ...range, locations, productionLabel: prod.label };
}
