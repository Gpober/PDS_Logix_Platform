import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { chicagoDay, getTracker } from '@/lib/production/trackerData';
import { byDepartment, NO_LOCATION, type TrackerBucket } from '@/lib/production/tracker';
import { CrmHeader, Empty } from '@/components/crm/ui';

export const dynamic = 'force-dynamic';

const n0 = (n: number) => n.toLocaleString('en-US');
const h1 = (n: number) => n0(Math.round(n * 10) / 10);
const day = (back: number) => new Date(Date.parse(`${chicagoDay(new Date())}T00:00:00Z`) - back * 86400_000).toISOString().slice(0, 10);

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: '7 days' },
  { key: '4weeks', label: '4 weeks' },
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
] as const;
const VIEWS = [{ key: 'total', label: 'Total' }, { key: 'daily', label: 'Daily' }, { key: 'weekly', label: 'Weekly' }] as const;

function resolve(key?: string): { key: string; from: string; to: string; label: string } {
  const today = day(0);
  const k = PERIODS.find((p) => p.key === key)?.key ?? 'today';
  const label = PERIODS.find((p) => p.key === k)!.label;
  if (k === 'yesterday') return { key: k, from: day(1), to: day(1), label };
  if (k === 'week') return { key: k, from: day(6), to: today, label };
  if (k === '4weeks') return { key: k, from: day(27), to: today, label };
  if (k === 'month') return { key: k, from: `${today.slice(0, 7)}-01`, to: today, label };
  if (k === 'last') {
    const [y, m] = today.split('-').map(Number);
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const p2 = (n: number) => String(n).padStart(2, '0');
    return { key: k, from: `${py}-${p2(pm)}-01`, to: `${py}-${p2(pm)}-${p2(last)}`, label };
  }
  return { key: 'today', from: today, to: today, label };
}

const chip = (on: boolean) => 'shrink-0 rounded-full px-3 py-1.5 text-sm ' + (on ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink');

/** One line of numbers that reads on a phone and lines up on a desktop. */
const usd2 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

function Stats({ photos, retakes, crs, hours, perHour, rate, pay }: { photos: number; retakes: number; crs: number; hours: number; perHour: number | null; rate?: string | null; pay?: number | null }) {
  const cell = (label: string, value: string) => (
    <div className="min-w-0"><div className="text-[11px] uppercase tracking-wider text-stone">{label}</div><div className="tabular-nums text-ink">{value}</div></div>
  );
  return (
    <div className="grid grid-cols-4 gap-x-2 gap-y-2 text-sm sm:w-[36rem] sm:grid-cols-7">
      {cell('Photos', photos ? n0(photos) : '—')}
      {cell('Retakes', retakes ? n0(retakes) : '—')}
      {cell('CRs', crs ? n0(crs) : '—')}
      {cell('Hours', hours ? h1(hours) : '—')}
      {cell('Per hr', perHour != null ? String(perHour) : '—')}
      {cell('Rate', rate ?? '—')}
      {cell('Pay', pay != null ? usd2(pay) : '—')}
    </div>
  );
}

/** A subtotal or total line: bold, tinted, so it reads apart from the people above it. */
function TotalRow({ title, stats }: { title: string; stats: Parameters<typeof Stats>[0] }) {
  return (
    <div className="-mx-4 flex flex-col gap-1.5 border-t border-line bg-ivory px-4 py-3 font-medium sm:-mx-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="text-ink">{title}</div>
      <Stats {...stats} />
    </div>
  );
}

function Row({ title, sub, stats }: { title: string; sub?: string; stats: Parameters<typeof Stats>[0] }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><div className="truncate font-medium text-ink">{title}</div>{sub && <div className="text-xs text-stone">{sub}</div>}</div>
      <Stats {...stats} />
    </div>
  );
}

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

  const t = res.locations.reduce((a, l) => ({ photos: a.photos + l.photos, crs: a.crs + l.crs, hours: a.hours + l.hours, retakes: a.retakes + l.retakes, pay: a.pay + l.pay }), { photos: 0, crs: 0, hours: 0, retakes: 0, pay: 0 });
  const href = (p: string, v: string) => `/crm/production?p=${p}&v=${v}`;
  const bucketStats = (b: TrackerBucket) => ({ photos: b.photos, retakes: b.retakes, crs: b.crs, hours: b.hours, perHour: b.perHour, pay: b.pay });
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
        {[
          ['Photos', n0(t.photos), t.retakes ? `${n0(t.retakes)} retakes` : ''],
          ['Condition reports', n0(t.crs), ''],
          ['Hours', t.hours ? h1(t.hours) : '—', ''],
          ['Per hour', t.hours ? String(Math.round(((t.photos + t.crs) / t.hours) * 10) / 10) : '—', 'photos + CRs'],
          ['Pay', t.pay ? usd2(t.pay) : '—', 'at each person’s rate'],
        ].map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border border-line bg-white px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-stone">{label}</div>
            <div className="font-display text-2xl text-ink">{value}</div>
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
          <TotalRow title="Total" stats={{ ...t, perHour: t.hours ? Math.round(((t.photos + t.crs) / t.hours) * 100) / 100 : null }} />
        </section>
      )}
      {view === 'total' && res.locations.map((loc) => (
        <section key={loc.location} className="rounded-2xl border border-line bg-white px-4 pb-1 pt-3 sm:px-5">
          <h2 className="font-display text-lg text-ink">{loc.location === NO_LOCATION ? 'Hours only' : loc.location}</h2>
          {loc.departments.map((d) => (
            <div key={d.name} className="mt-2">
              <div className="pt-1 text-xs font-medium uppercase tracking-wider text-tulip">{d.name}</div>
              {d.people.map((x) => <Row key={x.name} title={x.name} stats={x} />)}
              {loc.departments.length > 1 && <TotalRow title={`${d.name} total`} stats={d} />}
            </div>
          ))}
          <TotalRow title={`${loc.location === NO_LOCATION ? 'Hours only' : loc.location} total`} stats={loc} />
        </section>
      ))}

      <p className="text-center text-xs text-stone">
        {per.label} · {res.productionLabel}. Pay is every entry at the piece rate plus hours at the hourly rate, as on the Pay page, before Manheim’s count is applied. Photos count each package once; retakes are apart. Weeks run Thursday to Wednesday, like pay.
        {' '}<Link href="/crm/production/recon" className="underline">Month-end recon</Link> · <Link href="/crm/production/goals" className="underline">Goals &amp; import</Link>
      </p>
    </div>
  );
}
