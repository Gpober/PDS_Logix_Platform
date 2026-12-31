import { getBalanceSheet } from '@/lib/integrations/pdsbooks';
import { detailHref } from '@/lib/crm/finLinks';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi, StatRow, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

/** What the ledger says PDS owes today: the liability accounts on the balance sheet, nothing else. */
export default async function ApPage() {
  const res = await getBalanceSheet();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read what is owed: {res.message}</Empty>;
  const { liabilities, totalLiabilities, asOf } = res.data;
  const open = liabilities.filter((l) => Math.abs(l.amount) >= 0.005);

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">What the books owe, as of {asOf}</p>
      <div className="grid grid-cols-1 gap-3 sm:max-w-xs sm:mx-auto">
        <Kpi label="Total owed" value={usd(totalLiabilities)} sub="matches the balance sheet" />
      </div>
      {open.length === 0 ? <Empty>Nothing owed. There are no open vendor bills; payables are $0 in the books.</Empty> : (
        <div className="rounded-2xl border border-line bg-white p-5">
          <div className="space-y-1.5 text-sm">
            {open.map((l) => (
              <StatRow key={l.account} label={l.account} value={usd2(l.amount)} href={detailHref({ account: l.account, to: asOf, norm: 'credit', back: 'balance-sheet' })} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
