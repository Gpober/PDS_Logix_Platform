// One place that builds the "see the entries behind this number" links, so every
// figure on the Financials pages opens the same detail view and ties to its total.

export const ASSET_TYPES = ['Bank', 'Accounts Receivable', 'Other Current Asset', 'Fixed Asset', 'Other Asset'];
export const LIABILITY_TYPES = ['Accounts Payable', 'Credit Card', 'Other Current Liability', 'Long Term Liability'];
export const EQUITY_TYPES = ['Equity'];
export const PNL_TYPES = ['Income', 'Other Income', 'Cost of Goods Sold', 'Expense', 'Other Expense'];

export type DetailBack = 'pnl' | 'balance-sheet' | 'overview' | 'cash-flow' | 'forecast';

export interface DetailLink {
  account?: string;          // one account, by name
  types?: string[];          // or every account of these types (Income, Bank, ...)
  title?: string;
  from?: string;
  to?: string;
  /** Which side is the natural direction: income, liabilities and equity are credit; assets and expenses are debit. */
  norm?: 'debit' | 'credit';
  /** Only lines for this customer or vendor (and the sub-customers under it). */
  name?: string;
  back?: DetailBack;
  period?: string;
}

export function detailHref(o: DetailLink): string {
  const p = new URLSearchParams();
  if (o.account) p.set('account', o.account);
  if (o.types?.length) p.set('types', o.types.join('|'));
  if (o.title) p.set('title', o.title);
  if (o.from) p.set('from', o.from);
  if (o.to) p.set('to', o.to);
  if (o.norm) p.set('norm', o.norm);
  if (o.name) p.set('name', o.name);
  if (o.back) p.set('back', o.back);
  if (o.period) p.set('period', o.period);
  return `/crm/financials/account?${p.toString()}`;
}

export const dayBefore = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
};

export const monthEnd = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
