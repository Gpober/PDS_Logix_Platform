import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { getTracker } from '@/lib/production/trackerData';
import { byDepartment, NO_LOCATION, type TrackerBucket } from '@/lib/production/tracker';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { PERIODS, VIEWS, resolve } from '@/lib/production/periods';
import { Row, n0, h1, usd } from '@/components/crm/ProductionRows';

export const dynamic = 'force-dynamic';

const chip = (on: boolean) => 'shrink-0 rounded-full px-3 py-1.5 text-sm ' + (on ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink');

export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ p?: string; v?: string }> }) {
  const profile = await getCurrentProfile();
  if (!(profile?.role === 'owner' || profile?.role === 'admin')) {
    return (<><CrmHeader title="Production" /><Empty>Production is owner/admin-only and isn’t available on your account.</Empty></>);
  }
  const sp = await searchParams;
  const per = resolve(sp.p);
  const view = VIEWS.find((v) => v.key === sp.v)?.key ?? 'total';
  const res = await getTracker({ from: per.from, to: per.to });
  if (res.status === 'error') return <Empty>Couldn’t read production: {res.message}</Empty>;

  const t = res.locations.reduce((a, l) => ({ photos: a.photos + l.photos, crs: a.crs + l.crs, hours: a.hours + l.hours, retakes: a.retakes + l.retakes, pay: a.pay + l.pay, revenue: a.revenue + l.revenue, net: a.net + l.net }), { photos: 0, crs: 0, hours: 0, retakes: 0, pay: 0, revenue: 0, net: 0 });
  const href = (p: string, v: string) => `/crm/production?p=${p}&v=${v}`;
  const bucketStats = (b: TrackerBucket) => ({ photos: b.photos, retakes: b.retakes, crs: b.crs, hours: b.hours, perHour: b.perHour, pay: b.pay, revenue: b.revenue, net: b.net });
  const buckets = view === 'daily' ? res.days : res.weeks;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <CrmHeader title="Production" />

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"><div className="flex gap-2 sm:flex-wrap sm:justify-center">
        {PERIODS.map((p) => <Link key={p.key} href={href(p.key, view)} className={chip(per.key === p.key)}>{p.label}</Link>)}
      </div></div>
      <div className="flex justify-center gap-2">
        {VIEWS.map((v) => <Link key={v.key} href={href(per.key, v.key)} className={chip(view === v.key)}>{v.label}</Link>)}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          ['Earned from Manheim', t.revenue ? usd(t.revenue) : '—', 'units x what Manheim is billed', ''],
          ['Pay', t.pay ? usd(t.pay) : '—', 'at each person’s rate', ''],
          ['Net', usd(t.net), 'earned less pay', t.net < 0 ? 'text-red-600' : 'text-ink'],
          ['Hours', t.hours ? h1(t.hours) : '—', `${n0(t.photos)} photos · ${n0(t.crs)} CRs${t.retakes ? ` · ${n0(t.retakes)} retakes` : ''}`, 'text-ink'],
        ].map(([label, value, sub, tone]) => (
          <div key={label} className="rounded-2xl border border-line bg-white px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-stone">{label}</div>
            <div className={'font-display text-2xl ' + (tone || 'text-ink')}>{value}</div>
            {sub && <div className="text-xs text-stone">{sub}</div>}
          </div>
        ))}
      </div>
      {res.hoursNote && <p className="rounded-xl bg-ivory px-3 py-2 text-center text-sm text-stone">{res.hoursNote}</p>}
      {res.ratesNote && <p className="rounded-xl bg-ivory px-3 py-2 text-center text-sm text-stone">{res.ratesNote}</p>}

      {view !== 'total' && (
        buckets.length === 0
          ? <Empty>Nothing recorded for {per.label.toLowerCase()}.</Empty>
          : <section className="rounded-2xl border border-line bg-white px-4 py-1 sm:px-5">
              {buckets.map((b) => <Row key={b.key} title={b.label} stats={bucketStats(b)} />)}
            </section>
      )}

      {view === 'total' && res.locations.length === 0 && <Empty>Nothing recorded for {per.label.toLowerCase()} yet.</Empty>}
      {view === 'total' && res.locations.length > 0 && (
        <section className="rounded-2xl border border-line bg-white px-4 pb-1 pt-3 sm:px-5">
          <h2 className="font-display text-lg text-ink">By department</h2>
          {byDepartment(res.locations.flatMap((l) => l.people)).map((d) => <Row key={d.name} title={d.name} sub={`${d.people.length} ${d.people.length === 1 ? 'person' : 'people'}`} stats={d} />)}
          <Row total title="Total" stats={{ ...t, perHour: t.hours ? Math.round(((t.photos + t.crs) / t.hours) * 100) / 100 : null }} />
        </section>
      )}
      {view === 'total' && res.locations.map((loc) => (
        <section key={loc.location} className="rounded-2xl border border-line bg-white px-4 pb-1 pt-3 sm:px-5">
          <h2 className="font-display text-lg text-ink">{loc.location === NO_LOCATION ? 'Hours only' : loc.location}</h2>
          {loc.departments.map((d) => (
            <div key={d.name} className="mt-2">
              <div className="pt-1 text-xs font-medium uppercase tracking-wider text-tulip">{d.name}</div>
              {d.people.map((x) => <Row key={x.name} title={x.name} stats={x} href={`/crm/production/person?name=${encodeURIComponent(x.name)}&p=${per.key}`} />)}
              {loc.departments.length > 1 && <Row total title={`${d.name} total`} stats={d} />}
            </div>
          ))}
          <Row total title={`${loc.location === NO_LOCATION ? 'Hours only' : loc.location} total`} stats={loc} />
        </section>
      ))}

      <p className="text-center text-xs text-stone">
        {per.label} · {res.productionLabel}. Earned is each person’s units at the rate billed to Manheim (condition reports $19.50, Atlanta $21, photos $5, a 15+3 package as two; retakes bring in nothing). Pay is every entry at the piece rate plus hours at the hourly rate and any salary by the day, as in Payroll. Net is earned less pay, for photography and condition reports only: detailing is not billed per unit here. All of it is Connecteam’s count, before Manheim’s. Photos count each package once; retakes are apart. Weeks run Thursday to Wednesday, like pay.
        {' '}<Link href="/crm/production/recon" className="underline">Month-end recon</Link> · <Link href="/crm/production/goals" className="underline">Goals &amp; import</Link>
      </p>
    </div>
  );
}
