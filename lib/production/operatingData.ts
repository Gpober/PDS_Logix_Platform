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
