import { getCashFlowStatement } from '@/lib/integrations/pdsbooks';
import { resolveFinPeriod } from '@/lib/crm/finPeriod';
import { Empty } from '@/components/crm/ui';
import { dayBefore, detailHref } from '@/lib/crm/finLinks';
import { BooksNote, Kpi, PeriodChips, StatRow, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

function Lines({ id, title, lines, hrefFor }: { id: string; title: string; lines: { account: string; amount: number }[]; hrefFor: (account: string) => string }) {
  if (lines.length === 0) return null;
  return (
    <div id={id} className="scroll-mt-4 rounded-2xl border border-line bg-white p-5">
      <p className="mb-2 text-xs uppercase tracking-wider text-stone">{title}</p>
      <div className="space-y-1 border-t border-line pt-2 text-sm">
        {lines.slice(0, 60).map((l, i) => (
          <StatRow key={l.account + i} label={l.account} value={usd2(l.amount)} muted bad={l.amount < 0} href={hrefFor(l.account)} />
        ))}
      </div>
    </div>
  );
}

export default async function CashFlowStatementPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { key, from, to, label } = resolveFinPeriod((await searchParams).period);
  const res = await getCashFlowStatement({ from, to });
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read the cash-flow statement: {res.message}</Empty>;

  const d = res.data;
  const drill = (account: string) => detailHref({ account, from, to, back: 'cash-flow', period: key });
  const cash = (title: string, extra: { from?: string; to: string }) => detailHref({ types: ['Bank'], title, norm: 'debit', from: extra.from, to: extra.to, back: 'cash-flow', period: key });
  const hNet = cash(`Cash in and out — ${label}`, { from, to });
  const hBegin = cash(`Cash as of ${dayBefore(from)}`, { to: dayBefore(from) });
  const hEnd = cash(`Cash as of ${to}`, { to });

  return (
    <div className="space-y-6">
      <PeriodChips basePath="/crm/financials/cash-flow" current={key} />
      <p className="text-center text-xs text-stone">Statement of Cash Flows — {label} · direct/offset method, from the I AM CFO books.</p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Operating" value={usd(d.operating)} bad={d.operating < 0} href="#operating-in" sub="See the accounts" />
        <Kpi label="Investing" value={usd(d.investing)} bad={d.investing < 0} href="#investing" sub="See the accounts" />
        <Kpi label="Financing" value={usd(d.financing)} bad={d.financing < 0} href="#financing" sub="See the accounts" />
        <Kpi label="Net change" value={usd(d.netChange)} bad={d.netChange < 0} href={hNet} sub="See the entries" />
      </div>

      {d.cashAtBeginning != null && (
        <div className="rounded-2xl border border-line bg-white p-5">
          <div className="space-y-1.5 text-sm">
            <StatRow label="Cash at beginning" value={usd2(d.cashAtBeginning)} muted href={hBegin} />
            <StatRow label="Net change in cash" value={usd2(d.netChange)} bad={d.netChange < 0} href={hNet} />
            <div className="mt-1 border-t border-line pt-2"><StatRow label="Cash at end" value={usd2(d.cashAtEnd ?? 0)} strong href={hEnd} /></div>
          </div>
        </div>
      )}

      <Lines id="operating-in" title="Operating — money in" lines={d.operatingInflows} hrefFor={drill} />
      <Lines id="operating-out" title="Operating — money out" lines={d.operatingOutflows} hrefFor={drill} />
      <Lines id="investing" title="Investing" lines={d.investingLines} hrefFor={drill} />
      <Lines id="financing" title="Financing" lines={d.financingLines} hrefFor={drill} />

      <p className="text-center text-[11px] text-stone">Positive = cash in, negative = cash out. Bank-to-bank transfers net to zero. For the forward projection, see Cash Forecast.</p>
    </div>
  );
}
