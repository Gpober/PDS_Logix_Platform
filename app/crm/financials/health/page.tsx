import Link from 'next/link';
import { getBooksHealth, type HealthCheck, type HealthStatus } from '@/lib/integrations/pdsbooks';
import { Empty } from '@/components/crm/ui';
import { BooksNote, Kpi } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

const LABEL: Record<HealthStatus, { text: string; cls: string }> = {
  ok: { text: 'Good', cls: 'bg-[#DCFCE7] text-[#166534]' },
  warn: { text: 'Needs cleanup', cls: 'bg-[#FEF3C7] text-[#92400E]' },
  fail: { text: 'Off', cls: 'bg-[#FEE2E2] text-[#B91C1C]' },
  pending: { text: 'Not checked', cls: 'bg-line text-stone' },
};

function Row({ c }: { c: HealthCheck }) {
  const label = LABEL[c.status];
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-base text-ink">{c.title}</h2>
        <span className={'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ' + label.cls}>{label.text}</span>
      </div>
      <p className="mt-1 text-sm text-stone">{c.summary}</p>
      {c.rows && c.rows.length > 0 && (
        <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {c.rows.map((r, i) => (
            <div key={`${r.label}-${i}`} className="flex items-center justify-between gap-3">
              <span className="text-stone">{r.label}</span>
              <span className="tabular-nums text-ink">{r.value}</span>
            </div>
          ))}
        </div>
      )}
      {c.href && c.status !== 'ok' && (
        <Link href={c.href} className="mt-3 inline-block text-sm text-tulip underline underline-offset-4">Look at it</Link>
      )}
    </div>
  );
}

/** Whether the books agree with themselves, as of right now. */
export default async function BooksHealthPage() {
  const res = await getBooksHealth();
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t run the health check: {res.message}</Empty>;
  const { checks, failing, warning, asOf } = res.data;
  const good = checks.filter((c) => c.status === 'ok').length;

  return (
    <div className="space-y-6">
      <p className="text-center text-sm text-stone">Checked live, {asOf}. Every weekday morning the same checks run in the background, and a failing one reaches the owner brief.</p>
      <div className="grid grid-cols-3 gap-3 sm:max-w-xl sm:mx-auto">
        <Kpi label="Good" value={String(good)} />
        <Kpi label="Needs cleanup" value={String(warning)} />
        <Kpi label="Off" value={String(failing)} bad={failing > 0} />
      </div>
      <div className="space-y-3">
        {checks.map((c) => <Row key={c.key} c={c} />)}
      </div>
    </div>
  );
}
