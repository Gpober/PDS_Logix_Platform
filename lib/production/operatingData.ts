import { booksConfigured, getAccountDetail, type AccountLine } from '@/lib/integrations/pdsbooks';
import { readProduction } from './source';
import { buildOperating, type GlLine, type LocationRow, type ProdRow } from './operating';

export type OperatingResult =
  | { status: 'not_configured' }
  | { status: 'error'; message: string }
  | { status: 'ok'; from: string; to: string; locations: LocationRow[]; productionLabel: string };

const toGl = (l: AccountLine): GlLine => ({ date: l.date, account: l.account, customer: l.name, memo: l.memo, klass: l.klass, debit: l.debit, credit: l.credit });

/**
 * One month's reconciliation: what Manheim's count billed (the invoice lines in
 * the ledger, which is the revenue) against what Connecteam recorded, per person.
 */
export async function getOperating(range: { from: string; to: string }): Promise<OperatingResult> {
  if (!booksConfigured()) return { status: 'not_configured' };
  const [rev, prod] = await Promise.all([
    getAccountDetail(null, range, 20000, { types: ['Income'], norm: 'credit', title: 'Income' }),
    readProduction({ from: range.from, to: range.to, prefer: 'stored' }),
  ]);
  if (rev.status === 'error') return { status: 'error', message: rev.message };
  if (rev.status !== 'ok') return { status: 'not_configured' };
  const production: ProdRow[] = prod.rows.map((r) => ({ location: r.location, staff_name: r.staff_name, service_type: r.service_type }));
  return {
    status: 'ok',
    ...range,
    locations: buildOperating({ revenue: rev.data.lines.map(toGl), labor: [], production }),
    productionLabel: prod.label,
  };
}
