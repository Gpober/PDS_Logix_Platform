import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { getOperating } from '@/lib/production/operatingData';
import { PHOTO_15_3_WEIGHT } from '@/lib/production/operating';
import { CrmHeader, Empty, Table, Td, Th } from '@/components/crm/ui';
import { BooksNote, Kpi, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const n0 = (n: number) => n.toLocaleString('en-US');
const signed = (n: number) => (n > 0 ? `+${n0(n)}` : n < 0 ? `−${n0(-n)}` : '0');

function month(param?: string) {
  const now = new Date();
  const cur = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}`;
  const key = param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param <= cur ? param : cur;
  const [y, m] = key.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`; };
  return {
    from: `${key}-01`,
    to: key === cur ? `${cur}-${pad(now.getUTCDate())}` : `${key}-${pad(last)}`,
    label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    prev: shift(-1),
    next: key === cur ? null : shift(1),
    open: key === cur,
  };
}

export default async function OperatingPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const profile = await getCurrentProfile();
  if (!(profile?.role === 'owner' || profile?.role === 'admin')) {
    return (<><CrmHeader title="Month-end recon" /><Empty>Operating is owner/admin-only and isn’t available on your account.</Empty></>);
  }
  const p = month((await searchParams).m);
  const res = await getOperating({ from: p.from, to: p.to });
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read the books: {res.message}</Empty>;

  const revenue = res.locations.reduce((t, l) => t + l.revenue, 0);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <CrmHeader title="Month-end recon" />
      <p className="-mt-2 text-center text-sm text-stone">
        Revenue is Manheim’s count, as billed. Pay is the lower of Manheim’s count and what Connecteam recorded. The difference is the month-end recon.
      </p>

      <div className="flex items-center justify-center gap-2">
        <Link href={`/crm/production/recon?m=${p.prev}`} className="rounded-full border border-line px-3 py-2 text-sm text-stone hover:border-ink">‹ Earlier</Link>
        <div className="rounded-2xl border border-line bg-white px-6 py-2 text-center">
          <span className="block text-[11px] uppercase tracking-wider text-stone">Month{p.open ? ' · so far' : ''}</span>
          <span className="block font-display text-lg text-ink">{p.label}</span>
        </div>
        {p.next
          ? <Link href={`/crm/production/recon?m=${p.next}`} className="rounded-full border border-line px-3 py-2 text-sm text-stone hover:border-ink">Later ›</Link>
          : <span className="rounded-full border border-line px-3 py-2 text-sm text-stone opacity-30">Later ›</span>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi label="Revenue (Manheim)" value={usd(revenue)} />
        <Kpi label="Locations" value={String(res.locations.length)} />
        <Kpi label="Month" value={p.open ? 'Open' : 'Closed'} sub={p.open ? 'Manheim’s second half not in yet' : undefined} />
      </div>

      {res.locations.length === 0 && <Empty>Nothing billed or recorded in {p.label}.</Empty>}

      {res.locations.map((loc) => (
        <section key={loc.location} className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl text-ink">{loc.location}</h2>
            <p className="text-sm text-stone">Revenue {usd2(loc.revenue)}</p>
          </div>
          {loc.departments.filter((d) => d.department !== 'Other').map((d) => (
            <div key={d.department} className="space-y-2">
              <p className="text-sm">
                <span className="font-medium text-ink">{d.department}</span>
                <span className="text-stone"> · billed {usd2(d.billed)}{d.rate ? ` at ${usd2(d.rate)}` : ''}</span>
              </p>
              <Table head={<tr><Th>Person</Th><Th>Connecteam</Th><Th>Manheim</Th><Th>+/−</Th><Th>Payable</Th></tr>}>
                {d.people.filter((x) => x.billed !== 0 || x.recorded > 0).map((x) => {
                  const manheim = x.billedUnits;
                  const diff = manheim == null ? null : x.recorded - manheim;
                  return (
                    <tr key={x.name}>
                      <Td>{x.name}{!x.matched && <span className="ml-1 text-xs text-stone">· not in Connecteam</span>}</Td>
                      <Td>{n0(x.recorded)}</Td>
                      <Td>{manheim == null ? '—' : n0(manheim)}</Td>
                      <Td>{diff == null ? '—' : signed(diff)}</Td>
                      <Td>{manheim == null ? n0(x.recorded) : n0(Math.min(x.recorded, manheim))}</Td>
                    </tr>
                  );
                })}
              </Table>
            </div>
          ))}
        </section>
      ))}

      <p className="text-center text-xs text-stone">
        Revenue is the invoice lines in the books. Connecteam units are from production ({res.productionLabel}); a 15+3 photo package counts as {PHOTO_15_3_WEIGHT}. Retakes aren’t in Manheim’s count and aren’t shown.
        +/− is Connecteam minus Manheim; payable is the lower of the two. Photographers are paid by the hour, so their rows are for tracking only.
      </p>
    </div>
  );
}
