import { readProduction } from './source';
import { billedShares, type BilledShare } from './billedShares';
import type { InvoiceDetail } from '@/lib/integrations/pdsbooks';

// Who produced the work behind an invoice: the writers (condition reports) and
// photographers (photo packages) for the invoice's location and billing period,
// next to what the invoice bills for that department. Production is read from
// the synced copy, so a closed period answers at once.

export interface CrewGroup {
  department: 'Condition Reports' | 'Photography' | 'Retakes';
  /** The invoice's billed amount for this department, split by person (empty for retakes). */
  shares: BilledShare[];
  billedAmount: number | null;
  /** What the invoice bills for this department (null for retakes, which have no invoice line). */
  billed: number | null;
  /** Units recorded in production for the same location and period. */
  recorded: number;
  people: { name: string; units: number }[];
}

export type { BilledShare };

export interface InvoiceCrew {
  location: string;
  from: string;
  to: string;
  groups: CrewGroup[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const year = (y: number) => (y < 100 ? 2000 + y : y);

/** Billing period from the memo ("12.1.26_12.15.26", "11/16/26-11/30/26"), else the half-month ending on the invoice date. */
export function invoicePeriod(memo: string | null, invoiceDate: string): { from: string; to: string } | null {
  const m = memo?.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})\D{1,3}(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) {
    const from = `${year(+m[3])}-${pad(+m[1])}-${pad(+m[2])}`;
    const to = `${year(+m[6])}-${pad(+m[4])}-${pad(+m[5])}`;
    if (from <= to) return { from, to };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return null;
  const y = +invoiceDate.slice(0, 4), mo = +invoiceDate.slice(5, 7), d = +invoiceDate.slice(8, 10);
  if (d <= 15) return { from: `${y}-${pad(mo)}-01`, to: `${y}-${pad(mo)}-15` };
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${y}-${pad(mo)}-16`, to: `${y}-${pad(mo)}-${pad(last)}` };
}

function invoiceLocation(d: InvoiceDetail): string | null {
  for (const text of [d.location, d.memo, d.customer]) {
    const m = text?.match(/Manheim\s+([A-Za-z]+)/i);
    if (m) return `Manheim ${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}`;
  }
  return null;
}

const dept = (service: string | null): CrewGroup['department'] | null => {
  const s = (service ?? '').toLowerCase();
  if (s.startsWith('retake')) return 'Retakes';
  if (s === 'condition report') return 'Condition Reports';
  if (s.includes('photo')) return 'Photography';
  return null; // audits and anything else are not part of these invoice lines
};

export async function getInvoiceCrew(d: InvoiceDetail): Promise<InvoiceCrew | null> {
  const location = invoiceLocation(d);
  const period = invoicePeriod(d.memo, d.date);
  if (!location || !period) return null;

  const read = await readProduction({ from: period.from, to: period.to, location, prefer: 'stored' });
  const byDept = new Map<CrewGroup['department'], Map<string, number>>();
  for (const r of read.rows) {
    const g = dept(r.service_type);
    if (!g) continue;
    const name = (r.staff_name ?? '').trim() || 'Unassigned';
    const people = byDept.get(g) ?? new Map<string, number>();
    people.set(name, (people.get(name) ?? 0) + 1);
    byDept.set(g, people);
  }

  const linesFor = (match: (product: string) => boolean) =>
    d.lines.filter((l) => l.amount !== 0 && match((l.product ?? '').toLowerCase()));
  const billedLines: Record<CrewGroup['department'], ReturnType<typeof linesFor>> = {
    'Condition Reports': linesFor((p) => p === 'cr' || p.includes('condition')),
    Photography: linesFor((p) => p.includes('photo')),
    Retakes: [],
  };

  const groups: CrewGroup[] = [];
  for (const department of ['Condition Reports', 'Photography', 'Retakes'] as const) {
    const people = [...(byDept.get(department) ?? new Map<string, number>())]
      .map(([name, units]) => ({ name, units }))
      .sort((a, b) => b.units - a.units);
    const lines = billedLines[department];
    if (people.length === 0 && lines.length === 0) continue;
    const qty = lines.reduce((t, l) => t + l.qty, 0);
    groups.push({
      department,
      billed: lines.length ? qty : null,
      billedAmount: lines.length ? lines.reduce((t, l) => t + l.amount, 0) : null,
      recorded: people.reduce((t, p) => t + p.units, 0),
      people,
      shares: lines.length ? billedShares(lines, people) : [],
    });
  }
  return groups.length ? { location, ...period, groups } : null;
}
