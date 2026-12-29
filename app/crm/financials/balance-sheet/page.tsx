import { getBalanceSheet } from '@/lib/integrations/pdsbooks';
import Link from 'next/link';
import { ExportButton } from '@/components/crm/ExportButton';
import { Empty } from '@/components/crm/ui';
import { AccountSection, BooksNote, Kpi, StatRow, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

const fdate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export default async function BalanceSheetPage() {
  const res = await getBalanceSheet();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read the balance sheet: {res.message}</Empty>;

  const d = res.data;
  const drill = (account: string) => `/crm/financials/account?${new URLSearchParams({ account, to: d.asOf, back: 'balance-sheet' })}`;
  const totalLiabEquity = Math.round((d.totalLiabilities + d.totalEquity) * 100) / 100;
  const balanced = Math.abs(totalLiabEquity - d.totalAssets) < 1;

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">As of {fdate(d.asOf)}</p>
      <p className="mx-auto max-w-2xl text-center text-xs text-stone">
        This is the book balance from the QuickBooks ledger. Bank lines show what the books say, which can differ from
        the bank until the accounts are reconciled; a negative bank line means the books need attention, not that the
        account is overdrawn.
      </p>

      <div className="flex justify-center"><ExportButton raw fileName={`PDS balance sheet ${d.asOf}`} sheet="Balance sheet" rows={[
          ...d.assets.map((l) => ({ Section: 'Assets', Account: l.account, Amount: l.amount })),
          ...d.liabilities.map((l) => ({ Section: 'Liabilities', Account: l.account, Amount: l.amount })),
          ...d.equity.map((l) => ({ Section: 'Equity', Account: l.account, Amount: l.amount })),
          { Section: 'Equity', Account: `Earnings before ${d.asOf.slice(0, 4)}, not yet closed`, Amount: d.priorYearsIncome },
          { Section: 'Equity', Account: `Net income, ${d.asOf.slice(0, 4)} to date`, Amount: d.yearToDateIncome },
          { Section: 'Totals', Account: 'Total assets', Amount: d.totalAssets },
          { Section: 'Totals', Account: 'Total liabilities', Amount: d.totalLiabilities },
          { Section: 'Totals', Account: 'Total equity', Amount: d.totalEquity },
        ]} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi label="Total assets" value={usd(d.totalAssets)} />
        <Kpi label="Total liabilities" value={usd(d.totalLiabilities)} />
        <Kpi label="Total equity" value={usd(d.totalEquity)} />
      </div>

      <AccountSection title="Assets" lines={d.assets} total={d.totalAssets} hrefFor={drill} />
      <AccountSection title="Liabilities" lines={d.liabilities} total={d.totalLiabilities} hrefFor={drill} />

      <div className="rounded-2xl border border-line bg-white p-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs uppercase tracking-wider text-stone">Equity</p>
          <span className="font-display text-lg tabular-nums text-ink">{usd2(d.totalEquity)}</span>
        </div>
        <div className="space-y-1 border-t border-line pt-2 text-sm">
          {d.equity.map((l) => (
            <Link key={l.account} href={drill(l.account)} title="See the entries behind this number" className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-0.5 text-stone transition-colors hover:bg-blush/60 hover:text-ink">
              <span>{l.account}</span>
              <span className="tabular-nums underline decoration-dotted underline-offset-4">{usd2(l.amount)}</span>
            </Link>
          ))}
          <StatRow label={`Earnings from before ${d.asOf.slice(0, 4)}, not yet closed to Retained Earnings`} value={usd2(d.priorYearsIncome)} muted />
          <StatRow label={`Net income, ${d.asOf.slice(0, 4)} to date`} value={usd2(d.yearToDateIncome)} muted />
        </div>
      </div>

      <div className={'rounded-2xl border p-5 ' + (balanced ? 'border-line bg-white' : 'border-[#FBBF24]/50 bg-[#FBBF24]/10')}>
        <StatRow label="Total liabilities + equity" value={usd2(totalLiabEquity)} strong />
        <p className="mt-1 text-[11px] text-stone">
          {balanced ? 'Balances against total assets ✓' : `Off from total assets by ${usd2(totalLiabEquity - d.totalAssets)} — likely a timing or unclassified-account difference.`}
        </p>
      </div>
    </div>
  );
}
