import { getArAging } from '@/lib/integrations/pdsbooks';
import { ExportButton } from '@/components/crm/ExportButton';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

export default async function ArPage() {
  const res = await getArAging();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read receivables: {res.message}</Empty>;

  const { rows, totals, ledgerBalance } = res.data;
  const differs = ledgerBalance !== null && Math.abs(ledgerBalance - totals.total) >= 1;

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">Accounts receivable — who owes us, by age (as of today)</p>

      <div className="flex justify-center"><ExportButton raw fileName="PDS receivables aging" sheet="Receivables" rows={rows.map((r) => ({ Client: r.customer, Current: r.current, '31-60': r.d31_60, '61-90': r.d61_90, '90+': r.d90_plus, Total: r.total }))} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Kpi label="Total open" value={usd(totals.total)} />
        <Kpi label="Current" value={usd(totals.current)} />
        <Kpi label="31–60" value={usd(totals.d31_60)} />
        <Kpi label="61–90" value={usd(totals.d61_90)} />
        <Kpi label="90+" value={usd(totals.d90_plus)} bad={totals.d90_plus > 0} />
      </div>

      {differs && ledgerBalance !== null && (
        <div className="rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-5 text-center text-sm text-ink">
          <p className="font-medium">
            Open invoices total {usd2(totals.total)}; the books carry {usd2(ledgerBalance)} in receivables, a difference of {usd2(totals.total - ledgerBalance)}.
          </p>
          <p className="mx-auto mt-1 max-w-2xl text-stone">
            The balance sheet and the monthly packet use the ledger figure.{' '}
            {totals.total < ledgerBalance
              ? 'The invoice-by-invoice list on this page still comes from the old QuickBooks export, which stopped when the books moved to I AM CFO, so it cannot yet say who the money is owed by. The total above is right; the breakdown by customer is being rebuilt from the ledger.'
              : 'A payment or credit was probably recorded by journal entry instead of against the invoice, so the invoice still shows open.'}
          </p>
        </div>
      )}

      {rows.length === 0 ? <Empty>No open receivables.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-stone">
              <tr><th className="px-4 py-3 font-medium">Client</th><th className="px-4 py-3 font-medium">Current</th><th className="px-4 py-3 font-medium">31–60</th><th className="px-4 py-3 font-medium">61–90</th><th className="px-4 py-3 font-medium">90+</th><th className="px-4 py-3 font-medium">Total</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.customer} className="border-t border-line hover:bg-blush/30">
                  <td className="px-4 py-2.5 text-ink">{r.customer}</td>
                  <td className="px-4 py-2.5 tabular-nums text-stone">{r.current ? usd2(r.current) : '—'}</td>
                  <td className="px-4 py-2.5 tabular-nums text-stone">{r.d31_60 ? usd2(r.d31_60) : '—'}</td>
                  <td className="px-4 py-2.5 tabular-nums text-stone">{r.d61_90 ? usd2(r.d61_90) : '—'}</td>
                  <td className={'px-4 py-2.5 tabular-nums ' + (r.d90_plus ? 'text-[#B91C1C]' : 'text-stone')}>{r.d90_plus ? usd2(r.d90_plus) : '—'}</td>
                  <td className="px-4 py-2.5 font-medium tabular-nums text-ink">{usd2(r.total)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-blush/20 font-medium">
                <td className="px-4 py-2.5">Total</td>
                <td className="px-4 py-2.5 tabular-nums">{usd2(totals.current)}</td>
                <td className="px-4 py-2.5 tabular-nums">{usd2(totals.d31_60)}</td>
                <td className="px-4 py-2.5 tabular-nums">{usd2(totals.d61_90)}</td>
                <td className="px-4 py-2.5 tabular-nums">{usd2(totals.d90_plus)}</td>
                <td className="px-4 py-2.5 tabular-nums text-ink">{usd2(totals.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
