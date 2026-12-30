import { BackButton } from '@/components/crm/BackButton';
import Link from 'next/link';
import { getInvoiceDetail } from '@/lib/integrations/pdsbooks';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd2 } from '@/components/crm/FinReport';
import { ExportButton } from '@/components/crm/ExportButton';
import { CrewBreakdown } from '@/components/crm/CrewBreakdown';
import { getInvoiceCrew } from '@/lib/production/invoiceCrew';

export const dynamic = 'force-dynamic';

const fdate = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const entryHref = (n: string) => `/crm/financials/entry?n=${encodeURIComponent(n)}`;

// One invoice from the books: what was billed, what has been paid against it.
export default async function InvoicePage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const n = ((await searchParams).n ?? '').trim().slice(0, 40);
  if (!n) return <Empty>No invoice was chosen.</Empty>;
  const res = await getInvoiceDetail(n);
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read that invoice: {res.message}</Empty>;
  const d = res.data;
  if (!d) return <Empty>There is no invoice numbered {n} in the books.</Empty>;
  const paid = Math.round((d.total - d.balance) * 100) / 100;
  const billed = d.lines.filter((l) => l.amount !== 0);
  const crew = await getInvoiceCrew(d).catch(() => null);

  return (
    <div className="space-y-6">
      <BackButton href="/crm/financials/ar" label="Back to receivables" />
      <div className="text-center">
        <h2 className="font-display text-2xl">Invoice {d.number}</h2>
        <p className="mt-1 text-sm text-stone">{d.customer}{d.location && !d.customer.includes(d.location) ? ` · ${d.location}` : ''}</p>
        <p className="mt-1 text-xs text-stone">
          Dated {fdate(d.date)}{d.due ? ` · due ${fdate(d.due)}` : ''}{d.terms ? ` · ${d.terms}` : ''}
          {d.source === 'qbo_migration' ? ' · carried over from QuickBooks' : ''}
        </p>
        {d.memo ? <p className="mx-auto mt-2 max-w-2xl text-sm text-stone">{d.memo}</p> : null}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        <Kpi slim label="Billed" value={usd2(d.total)} href={d.ledgerEntry ? entryHref(d.ledgerEntry) : undefined} sub={d.ledgerEntry ? `Entry ${d.ledgerEntry}` : undefined} />
        <Kpi slim label="Paid" value={usd2(paid)} />
        <Kpi slim label="Still owed" value={usd2(d.balance)} bad={d.balance > 0 && d.due !== null && d.due < new Date().toISOString().slice(0, 10)} />
      </div>

      <div className="flex justify-center">
        <ExportButton raw fileName={`PDS invoice ${d.number}`} sheet="Lines" rows={d.lines.map((l) => ({ Service: l.product ?? '', Description: l.description ?? '', Class: l.klass ?? '', Qty: l.qty, Rate: l.rate, Amount: l.amount }))} />
      </div>

      {billed.length === 0 ? <Empty>The books hold the total for this invoice but not its lines.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="stack-table w-full text-sm">
            <thead className="border-b border-line text-xs text-stone">
              <tr>
                <th className="px-4 py-3 text-center font-medium">Service</th>
                <th className="px-4 py-3 text-center font-medium">Description</th>
                <th className="px-4 py-3 text-center font-medium">Qty</th>
                <th className="px-4 py-3 text-center font-medium">Rate</th>
                <th className="px-4 py-3 text-center font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {billed.map((l, i) => (
                <tr key={i} className="hover:bg-blush/30">
                  <td data-label="Service" className="px-4 py-2.5 text-ink">{l.product ?? ''}{l.klass ? <span className="block text-xs text-stone">{l.klass}</span> : null}</td>
                  <td data-primary="" className="px-4 py-2.5 text-stone">{l.description ?? ''}</td>
                  <td data-label="Qty" className="px-4 py-2.5 text-right tabular-nums text-stone">{l.qty.toLocaleString('en-US')}</td>
                  <td data-label="Rate" className="px-4 py-2.5 text-right tabular-nums text-stone">{usd2(l.rate)}</td>
                  <td data-label="Amount" className="px-4 py-2.5 text-right tabular-nums text-ink">{usd2(l.amount)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-line font-medium">
                <td data-primary="" className="px-4 py-2.5 text-ink" colSpan={4}>Total</td>
                <td data-label="Amount" className="px-4 py-2.5 text-right tabular-nums text-ink">{usd2(d.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {crew ? (
        <div className="rounded-2xl border border-line bg-white p-4">
          <h3 className="mb-1 text-center font-display text-lg">Writers and photographers</h3>
          <CrewBreakdown crew={crew} />
        </div>
      ) : null}

      <div>
        <h3 className="mb-3 text-center font-display text-lg">Payments applied</h3>
        {d.payments.length === 0 ? <Empty>No payment has been recorded against this invoice.</Empty> : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="stack-table w-full text-sm">
              <thead className="border-b border-line text-xs text-stone">
                <tr>
                  <th className="px-4 py-3 text-center font-medium">Received</th>
                  <th className="px-4 py-3 text-center font-medium">Reference</th>
                  <th className="px-4 py-3 text-center font-medium">Entry</th>
                  <th className="px-4 py-3 text-center font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.payments.map((p, i) => (
                  <tr key={i}>
                    <td data-label="Received" className="px-4 py-2.5 text-center text-stone">{fdate(p.date)}</td>
                    <td data-label="Reference" className="px-4 py-2.5 text-center text-stone">{p.reference ?? ''}{p.bank ? <span className="block text-xs">into {p.bank}</span> : null}{p.reversed ? <span className="block text-xs text-[#F87171]">Reversed</span> : null}</td>
                    <td data-label="Entry" className="px-4 py-2.5 text-center">{p.entry ? <Link href={entryHref(p.entry)} className="text-tulip hover:underline">{p.entry}</Link> : ''}</td>
                    <td data-label="Amount" className="px-4 py-2.5 text-right tabular-nums text-ink">{usd2(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
