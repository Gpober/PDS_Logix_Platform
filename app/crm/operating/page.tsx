import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { getTracker } from '@/lib/production/trackerData';
import { NO_LOCATION } from '@/lib/production/tracker';
import { CrmHeader, Empty, Table, Td, Th } from '@/components/crm/ui';
import { Kpi } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const n0 = (n: number) => n.toLocaleString('en-US');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
] as const;

function resolve(key?: string): { key: string; from: string; to: string; label: string } {
  const now = new Date();
  const today = ymd(now);
  const day = (back: number) => ymd(new Date(now.getTime() - back * 86400_000));
  const k = PERIODS.find((p) => p.key === key)?.key ?? 'today';
  if (k === 'yesterday') return { key: k, from: day(1), to: day(1), label: 'Yesterday' };
  if (k === 'week') return { key: k, from: day(6), to: today, label: 'Last 7 days' };
  if (k === 'month') return { key: k, from: `${today.slice(0, 7)}-01`, to: today, label: 'This month' };
  if (k === 'last') {
    const y = now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
    const m = now.getUTCMonth() === 0 ? 12 : now.getUTCMonth();
    return { key: k, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`, label: 'Last month' };
  }
  return { key: 'today', from: today, to: today, label: 'Today' };
}

export default async function OperatingPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const profile = await getCurrentProfile();
  if (!(profile?.role === 'owner' || profile?.role === 'admin')) {
    return (<><CrmHeader title="Operating" /><Empty>Operating is owner/admin-only and isn’t available on your account.</Empty></>);
  }
  const per = resolve((await searchParams).p);
  const res = await getTracker({ from: per.from, to: per.to });
  if (res.status === 'error') return <Empty>Couldn’t read production: {res.message}</Empty>;

  const total = res.locations.reduce((t, l) => ({ photos: t.photos + l.photos, crs: t.crs + l.crs, hours: t.hours + l.hours, retakes: t.retakes + l.retakes }), { photos: 0, crs: 0, hours: 0, retakes: 0 });
  const asOf = res.syncedAt ? new Date(res.syncedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <CrmHeader title="Operating" />
      <p className="-mt-2 text-center text-sm text-stone">Photos taken, condition reports written and hours worked, by person and location. Copied from Connecteam every hour.</p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {PERIODS.map((p) => (
          <Link key={p.key} href={`/crm/operating?p=${p.key}`}
            className={'rounded-full px-3 py-1.5 text-sm ' + (per.key === p.key ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink')}>
            {p.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Photos taken" value={n0(total.photos)} sub={total.retakes ? `${n0(total.retakes)} retakes` : undefined} />
        <Kpi label="Condition reports" value={n0(total.crs)} />
        <Kpi label="Hours worked" value={total.hours ? n0(Math.round(total.hours * 10) / 10) : '—'} />
        <Kpi label="Units per hour" value={total.hours ? String(Math.round(((total.photos + total.crs) / total.hours) * 10) / 10) : '—'} />
      </div>
      {res.hoursNote && <p className="rounded-xl bg-ivory px-3 py-2 text-center text-sm text-stone">{res.hoursNote}</p>}

      {res.locations.length === 0 && <Empty>Nothing recorded for {per.label.toLowerCase()} yet.</Empty>}

      {res.locations.map((loc) => (
        <section key={loc.location} className="space-y-2 rounded-2xl border border-line bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg text-ink">{loc.location === NO_LOCATION ? 'Hours only' : loc.location}</h2>
            <p className="text-sm text-stone">{n0(loc.photos)} photos · {n0(loc.crs)} CRs · {loc.hours ? `${n0(Math.round(loc.hours * 10) / 10)} h` : 'no hours'}</p>
          </div>
          <Table head={<tr><Th>Person</Th><Th>Photos</Th><Th>Retakes</Th><Th>CRs</Th><Th>Hours</Th><Th>Per hour</Th></tr>}>
            {loc.people.map((x) => (
              <tr key={x.name}>
                <Td>{x.name}</Td>
                <Td>{x.photos ? n0(x.photos) : '—'}</Td>
                <Td>{x.retakes ? n0(x.retakes) : '—'}</Td>
                <Td>{x.crs ? n0(x.crs) : '—'}</Td>
                <Td>{x.hours ? n0(Math.round(x.hours * 10) / 10) : '—'}</Td>
                <Td>{x.perHour != null ? String(x.perHour) : '—'}</Td>
              </tr>
            ))}
          </Table>
        </section>
      ))}

      <p className="text-center text-xs text-stone">
        {per.label} · {res.productionLabel}{asOf ? ` · hours as of ${asOf} ET` : ''}. Photos count each package (7 standard or 15+3) once; retakes are listed apart.
        Revenue and pay are on the <Link href="/crm/operating/recon" className="underline">month-end recon</Link>, which compares this to Manheim’s count.
      </p>
    </div>
  );
}
