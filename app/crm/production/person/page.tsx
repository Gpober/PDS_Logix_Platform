import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { getPersonDetail } from '@/lib/production/trackerData';
import { PERIODS, resolve } from '@/lib/production/periods';
import { CrmHeader, Empty, Table, Th, Td } from '@/components/crm/ui';
import { n0, h1, usd } from '@/components/crm/ProductionRows';

export const dynamic = 'force-dynamic';

const chip = (on: boolean) => 'shrink-0 rounded-full px-3 py-1.5 text-sm ' + (on ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink');

/** One person: what they did each day, what that earned the company, what they were paid, and the net. */
export default async function ProductionPersonPage({ searchParams }: { searchParams: Promise<{ name?: string; p?: string }> }) {
  const profile = await getCurrentProfile();
  const sp = await searchParams;
  const name = (sp.name ?? '').trim().slice(0, 120);
  if (!(profile?.role === 'owner' || profile?.role === 'admin')) {
    return (<><CrmHeader title="Production" /><Empty>Production is owner/admin-only and isn’t available on your account.</Empty></>);
  }
  if (!name) return (<><CrmHeader title="Production" /><Empty>Pick a person on the <Link href="/crm/production" className="underline">Production</Link> page.</Empty></>);
  const per = resolve(sp.p);
  const res = await getPersonDetail({ from: per.from, to: per.to }, name);
  const d = res.detail;
  const t = d.totals;
  const href = (p: string) => `/crm/production/person?name=${encodeURIComponent(name)}&p=${p}`;
  const tone = (n: number) => (n < 0 ? 'text-red-600' : 'text-ink');

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <CrmHeader title={name} />
      <p className="text-center text-sm text-stone">{[d.department, d.rate].filter(Boolean).join(' · ')}</p>

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"><div className="flex gap-2 sm:flex-wrap sm:justify-center">
        {PERIODS.map((p) => <Link key={p.key} href={href(p.key)} className={chip(per.key === p.key)}>{p.label}</Link>)}
      </div></div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          ['Earned from Manheim', t.revenue ? usd(t.revenue) : '—', 'text-ink'],
          ['Pay', t.pay ? usd(t.pay) : '—', 'text-ink'],
          ['Net', d.department === 'Detailing' ? '—' : usd(t.net), tone(t.net)],
          ['Hours', t.hours ? h1(t.hours) : '—', 'text-ink'],
        ].map(([label, value, cls]) => (
          <div key={label} className="rounded-2xl border border-line bg-white px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-stone">{label}</div>
            <div className={'font-display text-2xl ' + cls}>{value}</div>
          </div>
        ))}
      </div>
      <p className="text-center text-sm text-stone">
        {[t.photos ? `${n0(t.photos)} photos` : '', t.retakes ? `${n0(t.retakes)} retakes` : '', t.crs ? `${n0(t.crs)} condition reports` : '', t.perHour ? `${t.perHour} per hour` : ''].filter(Boolean).join(' · ') || 'Nothing recorded in this period.'}
      </p>
      {res.hoursNote && <p className="rounded-xl bg-ivory px-3 py-2 text-center text-sm text-stone">{res.hoursNote}</p>}

      {d.byLocation.length > 0 && (
        <section className="rounded-2xl border border-line bg-white px-4 py-3 sm:px-5">
          <h2 className="font-display text-lg text-ink">By location</h2>
          {d.byLocation.map((l) => (
            <div key={l.location} className="flex items-baseline justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
              <div className="min-w-0">
                <div className="font-medium text-ink">{l.location}</div>
                <div className="text-xs text-stone">{[l.photos ? `${n0(l.photos)} photos` : '', l.retakes ? `${n0(l.retakes)} retakes` : '', l.crs ? `${n0(l.crs)} CRs` : ''].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="shrink-0 tabular-nums text-ink">{l.revenue ? usd(l.revenue) : '—'}</div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-display text-lg text-ink">Day by day</h2>
        {d.days.length === 0 ? <Empty>Nothing recorded for {per.label.toLowerCase()}.</Empty> : (
          <Table head={<tr><Th>Day</Th><Th>Photos</Th><Th>Retakes</Th><Th>CRs</Th><Th>Hours</Th><Th>Earned</Th><Th>Pay</Th><Th>Net</Th></tr>}>
            {d.days.map((b) => (
              <tr key={b.key}>
                <Td primary>{b.label}</Td>
                <Td label="Photos">{b.photos || '—'}</Td>
                <Td label="Retakes">{b.retakes || '—'}</Td>
                <Td label="CRs">{b.crs || '—'}</Td>
                <Td label="Hours">{b.hours ? h1(b.hours) : '—'}</Td>
                <Td label="Earned">{b.revenue ? usd(b.revenue) : '—'}</Td>
                <Td label="Pay">{b.pay ? usd(b.pay) : '—'}</Td>
                <Td label="Net"><span className={tone(b.net)}>{d.department === 'Detailing' ? '—' : usd(b.net)}</span></Td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <p className="text-center text-xs text-stone">
        {per.label} · {res.productionLabel}. Connecteam’s count, before Manheim’s. Earned is units at the rate billed to Manheim; pay is as in Payroll.
        {' '}<Link href={`/crm/production?p=${per.key}`} className="underline">Back to Production</Link>
      </p>
    </div>
  );
}
