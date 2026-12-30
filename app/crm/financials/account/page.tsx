import { BackButton } from '@/components/crm/BackButton';
import Link from 'next/link';
import { getAccountDetail } from '@/lib/integrations/pdsbooks';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, usd2 } from '@/components/crm/FinReport';
import { ExportButton } from '@/components/crm/ExportButton';

export const dynamic = 'force-dynamic';

const isDay = (v?: string) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const fdate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// The entries behind one number on the P&L or balance sheet.
const BACKS: Record<string, { href: string; label: string }> = {
  'balance-sheet': { href: '/crm/financials/balance-sheet', label: 'balance sheet' },
  overview: { href: '/crm/financials', label: 'overview' },
  'cash-flow': { href: '/crm/financials/cash-flow', label: 'cash flow statement' },
  forecast: { href: '/crm/cashflow', label: 'cash forecast' },
};

export default async function AccountDetailPage({ searchParams }: { searchParams: Promise<{ account?: string; types?: string; title?: string; norm?: string; name?: string; from?: string; to?: string; back?: string; period?: string }> }) {
  const sp = await searchParams;
  const account = (sp.account ?? '').slice(0, 300);
  const types = (sp.types ?? '').split('|').map((t) => t.trim()).filter(Boolean).slice(0, 12);
  const title = (sp.title ?? '').slice(0, 120) || undefined;
  const norm = sp.norm === 'credit' || sp.norm === 'debit' ? sp.norm : undefined;
  const who = (sp.name ?? '').slice(0, 120) || undefined;
  const today = new Date().toISOString().slice(0, 10);
  const to = isDay(sp.to) ? sp.to! : today;
  const from = isDay(sp.from) ? sp.from : undefined;
  const known = sp.back ? BACKS[sp.back] : undefined;
  const back = known ?? { href: `/crm/financials/pnl${sp.period ? `?period=${encodeURIComponent(sp.period)}` : ''}`, label: 'profit and loss' };
  if (!account && types.length === 0) return <Empty>No account was chosen.</Empty>;

  const res = await getAccountDetail(account || null, { from, to }, 500, { types, name: who, norm, title });
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read that account: {res.message}</Empty>;
  const d = res.data;

  return (
    <div className="space-y-6">
      <BackButton href={back.href} label={`Back to the ${back.label}`} />
      <div className="text-center">
        <h2 className="font-display text-2xl">{d.account}</h2>
        <p className="mt-1 text-sm text-stone">
          {d.accountType ? `${d.accountType} · ` : types.length ? `${types.join(', ')} · ` : ''}{who ? `${who} · ` : ''}
          {d.from ? `${fdate(d.from)} to ${fdate(d.to)}` : `Everything through ${fdate(d.to)}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label={account ? 'Net for the account' : 'Net'} value={usd2(d.net)} />
        <Kpi label="Debits" value={usd2(d.totalDebit)} />
        <Kpi label="Credits" value={usd2(d.totalCredit)} />
        <Kpi label="Entries" value={d.lineCount.toLocaleString('en-US')} />
      </div>

      <div className="flex justify-center">
        <ExportButton
          raw
          fileName={`PDS ${d.account.replace(/[^\w ()-]+/g, ' ').trim().slice(0, 60)} detail`}
          sheet="Entries"
          rows={d.lines.map((l) => ({ Date: l.date, Account: l.account, Entry: l.entry ?? '', Type: l.type ?? '', Number: l.number ?? '', Name: l.name ?? '', Memo: l.memo ?? '', Class: l.klass ?? '', Debit: l.debit || '', Credit: l.credit || '' }))}
        />
      </div>

      {d.lines.length === 0 ? (
        <Empty>No entries in this account for that period.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="stack-table w-full text-sm">
            <thead className="border-b border-line text-xs text-stone">
              <tr>
                <th className="px-4 py-3 text-center font-medium">Date</th>
                {!account && <th className="px-4 py-3 text-center font-medium">Account</th>}
                <th className="px-4 py-3 text-center font-medium">Type</th>
                <th className="px-4 py-3 text-center font-medium">No.</th>
                <th className="px-4 py-3 text-center font-medium">Name</th>
                <th className="px-4 py-3 text-center font-medium">Memo</th>
                <th className="px-4 py-3 text-center font-medium">Debit</th>
                <th className="px-4 py-3 text-center font-medium">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.lines.map((l, i) => (
                <tr key={i} className="align-top hover:bg-blush/30">
                  <td data-label="Date" className="whitespace-nowrap px-4 py-2.5 text-stone">{fdate(l.date)}</td>
                  {!account && <td data-label="Account" className="px-4 py-2.5 text-stone">{l.account}</td>}
                  <td data-label="Type" className="px-4 py-2.5 text-stone">{l.type ?? ''}</td>
                  <td data-label="Entry" className="whitespace-nowrap px-4 py-2.5">{l.entry ? <Link href={`/crm/financials/entry?n=${encodeURIComponent(l.entry)}&d=${l.date}${l.type ? `&t=${encodeURIComponent(l.type)}` : ''}`} className="text-tulip hover:underline">{l.number || l.entry}</Link> : <span className="text-stone">{l.number ?? ''}</span>}</td>
                  <td data-primary="" className="px-4 py-2.5 text-ink">{l.name ?? ''}{l.klass ? <span className="block text-xs text-stone">{l.klass}</span> : null}</td>
                  <td data-label="Memo" className="max-w-xs px-4 py-2.5 text-stone">{l.memo ?? ''}</td>
                  <td data-label="Debit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{l.debit ? usd2(l.debit) : ''}</td>
                  <td data-label="Credit" className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{l.credit ? usd2(l.credit) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.lineCount > d.lines.length && (
        <p className="text-center text-xs text-stone">
          Showing the {d.lines.length.toLocaleString('en-US')} most recent of {d.lineCount.toLocaleString('en-US')} entries. The totals above cover all of them.
        </p>
      )}
    </div>
  );
}
