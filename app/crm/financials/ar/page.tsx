import Link from 'next/link';
import { getArAging } from '@/lib/integrations/pdsbooks';
import { ExportButton } from '@/components/crm/ExportButton';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

type Bucket = 'current' | '31-60' | '61-90' | '90plus';
const BUCKETS: Record<Bucket, { label: string; test: (days: number) => boolean }> = {
  current: { label: 'Current (30 days or less)', test: (d) => d <= 30 },
  '31-60': { label: '31–60 days late', test: (d) => d > 30 && d <= 60 },
  '61-90': { label: '61–90 days late', test: (d) => d > 60 && d <= 90 },
  '90plus': { label: 'More than 90 days late', test: (d) => d > 90 },
};
const bucketHref = (bucket: Bucket, customer?: string) => `/crm/financials/ar?bucket=${bucket}${customer ? `&customer=${encodeURIComponent(customer)}` : ''}`;

export default async function ArPage({ searchParams }: { searchParams: Promise<{ bucket?: string; customer?: string }> }) {
  const sp = await searchParams;
  const bucket = (sp.bucket && sp.bucket in BUCKETS ? sp.bucket : undefined) as Bucket | undefined;
  const customerFilter = (sp.customer ?? '').slice(0, 120) || undefined;
  const res = await getArAging();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read receivables: {res.message}</Empty>;

  const { rows, totals, ledgerBalance, invoices } = res.data;
  const shown = invoices.filter((i) => (!bucket || BUCKETS[bucket].test(i.daysPastDue)) && (!customerFilter || (i.customer.split(':')[0] || '').trim() === customerFilter));
  const filtered = Boolean(bucket || customerFilter);
  const fd = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
  const differs = ledgerBalance !== null && Math.abs(ledgerBalance - totals.total) >= 1;

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">Accounts receivable: unpaid invoices in the I AM CFO books, as of today</p>

      <div className="flex justify-center"><ExportButton raw fileName="PDS open invoices" sheet="Open invoices" rows={invoices.map((i) => ({ Invoice: i.number, Customer: i.customer, Location: i.location ?? '', Dated: i.date, Due: i.due ?? '', 'Days late': i.daysPastDue, Total: i.total, Balance: i.balance }))} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="col-span-2 sm:col-span-1"><Kpi label="Total open" value={usd(totals.total)} href={`/crm/financials/account?account=${encodeURIComponent('Accounts Receivable (A/R)')}&back=balance-sheet`} sub="See the entries" /></div>
        <Kpi label="Current" value={usd(totals.current)} href={bucketHref('current')} sub="See the invoices" />
        <Kpi label="31–60" value={usd(totals.d31_60)} href={bucketHref('31-60')} sub="See the invoices" />
        <Kpi label="61–90" value={usd(totals.d61_90)} href={bucketHref('61-90')} sub="See the invoices" />
        <Kpi label="90+" value={usd(totals.d90_plus)} bad={totals.d90_plus > 0} href={bucketHref('90plus')} sub="See the invoices" />
      </div>

      {differs && ledgerBalance !== null && (
        <div className="rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-5 text-center text-sm text-ink">
          Open invoices total {usd2(totals.total)}, but the ledger carries {usd2(ledgerBalance)} in receivables: a difference of {usd2(totals.total - ledgerBalance)} that needs looking at.
        </div>
      )}

      {rows.length === 0 ? <Empty>No open receivables.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="stack-table w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-stone">
              <tr><th className="px-4 py-3 font-medium">Client</th><th className="px-4 py-3 font-medium">Current</th><th className="px-4 py-3 font-medium">31–60</th><th className="px-4 py-3 font-medium">61–90</th><th className="px-4 py-3 font-medium">90+</th><th className="px-4 py-3 font-medium">Total</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.customer} className="border-t border-line hover:bg-blush/30">
                  <td data-primary="" className="px-4 py-2.5 text-ink"><Link href={`/crm/financials/ar?customer=${encodeURIComponent(r.customer)}`} className="hover:text-tulip hover:underline">{r.customer}</Link></td>
                  <td data-label="Current" className="px-4 py-2.5 tabular-nums text-stone">{r.current ? <Link href={bucketHref('current', r.customer)} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(r.current)}</Link> : '—'}</td>
                  <td data-label="31 to 60 days" className="px-4 py-2.5 tabular-nums text-stone">{r.d31_60 ? <Link href={bucketHref('31-60', r.customer)} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(r.d31_60)}</Link> : '—'}</td>
                  <td data-label="61 to 90 days" className="px-4 py-2.5 tabular-nums text-stone">{r.d61_90 ? <Link href={bucketHref('61-90', r.customer)} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(r.d61_90)}</Link> : '—'}</td>
                  <td data-label="Over 90 days" className={'px-4 py-2.5 tabular-nums ' + (r.d90_plus ? 'text-[#B91C1C]' : 'text-stone')}>{r.d90_plus ? <Link href={bucketHref('90plus', r.customer)} className="underline decoration-dotted underline-offset-4">{usd2(r.d90_plus)}</Link> : '—'}</td>
                  <td data-label="Total" className="px-4 py-2.5 font-medium tabular-nums text-ink"><Link href={`/crm/financials/ar?customer=${encodeURIComponent(r.customer)}`} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(r.total)}</Link></td>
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

      {invoices.length > 0 && (
        <div id="invoices" className="scroll-mt-4">
          <h3 className="mb-1 text-center font-display text-lg">Open invoices</h3>
          {filtered ? (
            <p className="mb-3 text-center text-xs text-stone">
              Showing {shown.length} of {invoices.length}{bucket ? ` · ${BUCKETS[bucket].label}` : ''}{customerFilter ? ` · ${customerFilter}` : ''} ·{' '}
              <Link href="/crm/financials/ar" className="text-tulip hover:underline">show all</Link>
            </p>
          ) : <div className="mb-3" />}
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="stack-table w-full text-sm">
              <thead className="border-b border-line text-xs text-stone">
                <tr>
                  <th className="px-4 py-3 text-center font-medium">Invoice</th>
                  <th className="px-4 py-3 text-center font-medium">Customer</th>
                  <th className="px-4 py-3 text-center font-medium">Dated</th>
                  <th className="px-4 py-3 text-center font-medium">Due</th>
                  <th className="px-4 py-3 text-center font-medium">Days late</th>
                  <th className="px-4 py-3 text-center font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((i) => (
                  <tr key={i.number} className="hover:bg-blush/30">
                    <td data-label="Invoice" className="px-4 py-2.5 text-center"><Link href={`/crm/financials/invoice?n=${encodeURIComponent(i.number)}`} className="text-tulip hover:underline">{i.number}</Link></td>
                    <td data-primary="" className="px-4 py-2.5 text-ink">
                      {i.customer}
                      {i.location && !i.customer.includes(i.location) ? <span className="block text-xs text-stone">{i.location}</span> : null}
                      {i.source === 'qbo_migration' ? <span className="block text-xs text-stone">Carried over from QuickBooks</span> : null}
                    </td>
                    <td data-label="Dated" className="whitespace-nowrap px-4 py-2.5 text-center text-stone">{fd(i.date)}</td>
                    <td data-label="Due" className="whitespace-nowrap px-4 py-2.5 text-center text-stone">{fd(i.due)}</td>
                    <td data-label="Days late" className={'px-4 py-2.5 text-center tabular-nums ' + (i.daysPastDue > 0 ? 'text-[#F87171]' : 'text-stone')}>{i.daysPastDue > 0 ? i.daysPastDue : 'Not due'}</td>
                    <td data-label="Balance" className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums"><Link href={`/crm/financials/invoice?n=${encodeURIComponent(i.number)}`} className="text-ink hover:text-tulip hover:underline">{usd2(i.balance)}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
