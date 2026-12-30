import { BackButton } from '@/components/crm/BackButton';
import Link from 'next/link';
import { getEntryDetail } from '@/lib/integrations/pdsbooks';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd2 } from '@/components/crm/FinReport';
import { ExportButton } from '@/components/crm/ExportButton';

export const dynamic = 'force-dynamic';

const fdate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const accountHref = (account: string) => `/crm/financials/account?account=${encodeURIComponent(account)}&back=balance-sheet`;

// One journal entry in full: every account it touched, debits against credits.
export default async function EntryPage({ searchParams }: { searchParams: Promise<{ n?: string; d?: string; t?: string }> }) {
  const sp = await searchParams;
  const n = (sp.n ?? '').trim().slice(0, 40);
  const d0 = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') ? sp.d : undefined;
  const t0 = d0 && sp.t ? sp.t.slice(0, 60) : undefined;
  if (!n) return <Empty>No entry was chosen.</Empty>;
  const res = await getEntryDetail(n, { date: d0, type: t0 });
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read that entry: {res.message}</Empty>;
  const d = res.data;
  if (!d) return <Empty>There is no entry numbered {n} in the books.</Empty>;
  if (d.choices.length > 1) {
    return (
      <div className="space-y-4 text-center">
        <h2 className="font-display text-2xl">Entry {d.entry}</h2>
        <p className="text-sm text-stone">This number was reused in the old QuickBooks records. Choose the transaction you mean.</p>
        <div className="mx-auto max-w-md divide-y divide-line rounded-2xl border border-line bg-white">
          {d.choices.map((c) => (
            <Link key={`${c.date}|${c.type}`} href={`/crm/financials/entry?n=${encodeURIComponent(d.entry)}&d=${c.date}${c.type ? `&t=${encodeURIComponent(c.type)}` : ''}`} className="block px-4 py-2.5 text-sm text-tulip hover:underline">
              {fdate(c.date)}{c.type ? ` · ${c.type}` : ''}
            </Link>
          ))}
        </div>
      </div>
    );
  }
  const balanced = Math.abs(d.totalDebit - d.totalCredit) < 0.005;

  return (
    <div className="space-y-6">
      <BackButton />
      <div className="text-center">
        <h2 className="font-display text-2xl">Entry {d.entry}</h2>
        <p className="mt-1 text-sm text-stone">
          {fdate(d.date)}
          {d.type ? ` · ${d.type}` : ''}
          {d.number ? ` no. ${d.number}` : ''}
        </p>
        <p className="mt-1 text-xs text-stone">
          {d.source === 'I AM CFO' ? 'Entered in I AM CFO' : 'Carried over from QuickBooks'}
          {d.source === 'I AM CFO' && d.writtenAt ? ` on ${fdate(d.writtenAt)}` : ''}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        <Kpi slim label="Debits" value={usd2(d.totalDebit)} />
        <Kpi slim label="Credits" value={usd2(d.totalCredit)} />
        <Kpi slim label="In balance" value={balanced ? 'Yes' : `Off by ${usd2(Math.abs(d.totalDebit - d.totalCredit))}`} bad={!balanced} />
      </div>

      <div className="flex justify-center">
        <ExportButton raw fileName={`PDS entry ${d.entry}`} sheet="Entry" rows={d.lines.map((l) => ({ Account: l.account, Name: l.name ?? '', Class: l.klass ?? '', Memo: l.memo ?? '', Debit: l.debit || '', Credit: l.credit || '' }))} />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="stack-table w-full text-sm">
          <thead className="border-b border-line text-xs text-stone">
            <tr>
              <th className="px-4 py-3 text-center font-medium">Account</th>
              <th className="px-4 py-3 text-center font-medium">Name</th>
              <th className="px-4 py-3 text-center font-medium">Memo</th>
              <th className="px-4 py-3 text-center font-medium">Debit</th>
              <th className="px-4 py-3 text-center font-medium">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {d.lines.map((l, i) => (
              <tr key={i} className="align-top hover:bg-blush/30">
                <td data-primary="" className="px-4 py-2.5">
                  <Link href={accountHref(l.account)} className="text-tulip hover:underline">{l.account}</Link>
                  {l.accountType ? <span className="block text-xs text-stone">{l.accountType}</span> : null}
                </td>
                <td data-label="Name" className="px-4 py-2.5 text-ink">{l.name ?? ''}{l.klass ? <span className="block text-xs text-stone">{l.klass}</span> : null}</td>
                <td data-label="Memo" className="max-w-sm px-4 py-2.5 text-stone">{l.memo ?? ''}</td>
                <td data-label="Debit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{l.debit ? usd2(l.debit) : ''}</td>
                <td data-label="Credit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{l.credit ? usd2(l.credit) : ''}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-line font-medium">
              <td data-primary="" className="px-4 py-2.5 text-ink" colSpan={3}>Total</td>
              <td data-label="Debit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{usd2(d.totalDebit)}</td>
              <td data-label="Credit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{usd2(d.totalCredit)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
