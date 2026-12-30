import Link from 'next/link';
import { getApAging } from '@/lib/integrations/pdsbooks';
import { detailHref } from '@/lib/crm/finLinks';
import { ExportButton } from '@/components/crm/ExportButton';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

export default async function ApPage() {
  const res = await getApAging();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read payables: {res.message}</Empty>;

  const { rows, totals, ledgerBalance, billCount, oldestBill, newestBill } = res.data;
  // The ledger is what the balance sheet and the monthly packet report. When
  // QuickBooks' open-bill list disagrees with it, say so and lead with the ledger.
  const differs = ledgerBalance !== null && Math.abs(ledgerBalance - totals.total) >= 1;
  const owed = ledgerBalance ?? totals.total;
  const fdate = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">Accounts payable: what the books carry today</p>

      <div className="flex justify-center"><ExportButton raw fileName="PDS payables aging" sheet="Payables" rows={rows.map((r) => ({ Vendor: r.vendor, Current: r.current, '31-60': r.d31_60, '61-90': r.d61_90, '90+': r.d90_plus, Total: r.total }))} /></div>
      {differs ? (
        <div className="grid grid-cols-2 gap-3">
          <Kpi label="Owed per the books" value={usd(owed)} sub="matches the balance sheet · see the entries" href={`/crm/financials/account?account=${encodeURIComponent('Accounts Payable (A/P)')}&back=balance-sheet`} />
          <Kpi label="Old QuickBooks bills" value={usd(totals.total)} sub={`${billCount} bill${billCount === 1 ? '' : 's'} · not owed`} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Kpi label="Total owed" value={usd(owed)} sub="See the entries" href={`/crm/financials/account?account=${encodeURIComponent('Accounts Payable (A/P)')}&back=balance-sheet`} />
          <Kpi label="Current" value={usd(totals.current)} />
          <Kpi label="31–60" value={usd(totals.d31_60)} />
          <Kpi label="61–90" value={usd(totals.d61_90)} />
          <Kpi label="90+" value={usd(totals.d90_plus)} bad={totals.d90_plus > 0} />
        </div>
      )}

      {differs && (
        <div className="rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-5 text-center text-sm text-ink">
          <p className="font-medium">
            The books carry {usd2(owed)} in payables. The list below is {billCount} old bill{billCount === 1 ? '' : 's'} left over from QuickBooks, totaling {usd2(totals.total)}.
          </p>
          <p className="mx-auto mt-1 max-w-2xl text-stone">
            Those bills are dated {fdate(oldestBill)} to {fdate(newestBill)}, from before the books moved to I AM CFO. Their balance was cleared in the
            ledger, but the bills were never marked paid in QuickBooks, so its last export still lists them. The balance sheet and the monthly packet
            use the ledger figure. Nothing on this list is money owed today.
          </p>
        </div>
      )}

      {rows.length === 0 ? <Empty>No open payables.</Empty> : differs && owed === 0 ? null : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="stack-table w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-stone">
              <tr><th className="px-4 py-3 font-medium">Vendor</th><th className="px-4 py-3 font-medium">Current</th><th className="px-4 py-3 font-medium">31–60</th><th className="px-4 py-3 font-medium">61–90</th><th className="px-4 py-3 font-medium">90+</th><th className="px-4 py-3 font-medium">Total</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.vendor} className="border-t border-line hover:bg-blush/30">
                  <td data-primary="" className="px-4 py-2.5 text-ink"><Link href={detailHref({ account: 'Accounts Payable (A/P)', name: r.vendor, title: `Payables — ${r.vendor}`, norm: 'credit', back: 'balance-sheet' })} title="See what the books hold for this vendor" className="hover:text-tulip hover:underline">{r.vendor}</Link></td>
                  <td data-label="Current" className="px-4 py-2.5 tabular-nums text-stone">{r.current ? usd2(r.current) : '—'}</td>
                  <td data-label="31 to 60 days" className="px-4 py-2.5 tabular-nums text-stone">{r.d31_60 ? usd2(r.d31_60) : '—'}</td>
                  <td data-label="61 to 90 days" className="px-4 py-2.5 tabular-nums text-stone">{r.d61_90 ? usd2(r.d61_90) : '—'}</td>
                  <td data-label="Over 90 days" className={'px-4 py-2.5 tabular-nums ' + (r.d90_plus ? 'text-[#B91C1C]' : 'text-stone')}>{r.d90_plus ? usd2(r.d90_plus) : '—'}</td>
                  <td data-label="Total" className="px-4 py-2.5 font-medium tabular-nums text-ink"><Link href={detailHref({ account: 'Accounts Payable (A/P)', name: r.vendor, title: `Payables — ${r.vendor}`, norm: 'credit', back: 'balance-sheet' })} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(r.total)}</Link></td>
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-blush/20 font-medium">
                <td data-primary="" className="px-4 py-2.5">Total</td>
                <td data-label="Current" className="px-4 py-2.5 tabular-nums">{usd2(totals.current)}</td>
                <td data-label="31 to 60 days" className="px-4 py-2.5 tabular-nums">{usd2(totals.d31_60)}</td>
                <td data-label="61 to 90 days" className="px-4 py-2.5 tabular-nums">{usd2(totals.d61_90)}</td>
                <td data-label="Over 90 days" className="px-4 py-2.5 tabular-nums">{usd2(totals.d90_plus)}</td>
                <td data-label="Total" className="px-4 py-2.5 tabular-nums text-ink">{usd2(totals.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
