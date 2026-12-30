import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { billingHalf, getOperating, getPayable } from '@/lib/production/operatingData';
import { PHOTO_15_3_WEIGHT } from '@/lib/production/operating';
import { CrmHeader, Empty, Table, Td, Th } from '@/components/crm/ui';
import { BooksNote, Kpi, usd, usd2 } from '@/components/crm/FinReport';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');

/** A calendar month, because pay accrues at month end and the books reverse it on the 1st. */
function month(param?: string): { key: string; from: string; to: string; label: string; prev: string; next: string | null } {
  const now = new Date();
  const cur = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}`;
  const key = param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param <= cur ? param : cur;
  const [y, m] = key.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = `${cur}-${pad(now.getUTCDate())}`;
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`; };
  const to = key === cur ? today : `${key}-${pad(last)}`;
  return {
    key, from: `${key}-01`, to,
    label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    prev: shift(-1),
    next: key === cur ? null : shift(1),
  };
}

export default async function OperatingPage({ searchParams }: { searchParams: Promise<{ m?: string; h?: string }> }) {
  const profile = await getCurrentProfile();
  if (!(profile?.role === 'owner' || profile?.role === 'admin')) {
    return (<><CrmHeader title="Operating" /><Empty>Operating is owner/admin-only and isn’t available on your account.</Empty></>);
  }
  const sp = await searchParams;
  const p = month(sp.m);
  const half = billingHalf(sp.h ?? '') ?? (() => {
    // The half that has most recently ended: the one whose pay is being settled.
    const t = new Date();
    const d = t.getUTCDate();
    const y = t.getUTCFullYear(), mo = t.getUTCMonth() + 1;
    if (d >= 16) return billingHalf(`${y}-${pad(mo)}-1`)!;
    const pm = mo === 1 ? 12 : mo - 1, py = mo === 1 ? y - 1 : y;
    return billingHalf(`${py}-${pad(pm)}-2`)!;
  })();
  const halfKey = sp.h && billingHalf(sp.h) ? sp.h : `${half.from.slice(0, 7)}-${half.from.endsWith('01') ? 1 : 2}`;
  const payable = await getPayable({ from: half.from, to: half.to });
  const res = await getOperating({ from: p.from, to: p.to });
  if (res.status === 'not_configured') return <BooksNote />;
  if (res.status === 'error') return <Empty>Couldn’t read the books: {res.message}</Empty>;

  const total = res.locations.reduce((a, l) => ({ revenue: a.revenue + l.revenue, labor: a.labor + l.labor }), { revenue: 0, labor: 0 });
  const margin = total.revenue - total.labor;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CrmHeader title="Operating" />
      <p className="-mt-2 text-center text-sm text-stone">
        Billed, recorded and paid, tied to the general ledger’s own lines — one row per person, per department, per location.
      </p>

      <div className="flex items-center justify-center gap-2">
        <Link href={`/crm/operating?m=${p.prev}`} className="rounded-full border border-line px-3 py-2 text-sm text-stone hover:border-ink">‹ Earlier</Link>
        <div className="rounded-2xl border border-line bg-white px-6 py-2 text-center">
          <span className="block text-[11px] uppercase tracking-wider text-stone">Month{p.next ? '' : ' · so far'}</span>
          <span className="block font-display text-lg text-ink">{p.label}</span>
        </div>
        {p.next
          ? <Link href={`/crm/operating?m=${p.next}`} className="rounded-full border border-line px-3 py-2 text-sm text-stone hover:border-ink">Later ›</Link>
          : <span className="rounded-full border border-line px-3 py-2 text-sm text-stone opacity-30">Later ›</span>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Billed" value={usd(total.revenue)} />
        <Kpi label="Labor accrued" value={usd(total.labor)} />
        <Kpi label="Margin" value={usd(margin)} sub={total.revenue > 0 ? `${Math.round((margin / total.revenue) * 1000) / 10}%` : undefined} bad={margin < 0} />
        <Kpi label="Retakes not billed" value={String(res.locations.reduce((t, l) => t + l.retakes, 0))} sub="recorded in production" />
      </div>

      <PayableSection halfKey={halfKey} label={half.label} result={payable} />

      {res.locations.length === 0 && <Empty>Nothing billed or accrued in {p.label}.</Empty>}

      {res.locations.map((loc) => (
        <section key={loc.location} className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl text-ink">{loc.location}</h2>
            <p className="text-sm text-stone">
              Billed {usd2(loc.revenue)} · Labor {usd2(loc.labor)} · <span className={loc.margin < 0 ? 'text-red-700' : 'text-ink'}>Margin {usd2(loc.margin)}{loc.marginPct != null ? ` (${loc.marginPct}%)` : ''}</span>
            </p>
          </div>
          {loc.retakes > 0 && (
            <p className="rounded-xl bg-ivory px-3 py-2 text-sm text-stone">
              {loc.retakes.toLocaleString('en-US')} retakes recorded, no invoice line{loc.retakeValueIfBilled != null ? ` (${usd(loc.retakeValueIfBilled)} at the photo rate, if they were billable)` : ''}.
            </p>
          )}
          {loc.departments.map((d) => (
            <div key={d.department} className="space-y-2">
              <p className="text-sm">
                <span className="font-medium text-ink">{d.department}</span>
                <span className="text-stone">
                  {' '}· billed {usd2(d.billed)}{d.billedUnits != null ? ` (${d.billedUnits.toLocaleString('en-US')} at ${usd2(d.rate!)})` : ''}
                  {' '}· recorded {d.recorded.toLocaleString('en-US')} · labor {usd2(d.labor)}
                  {d.gapUnits != null && d.gapUnits !== 0 ? ` · ${d.gapUnits > 0 ? 'recorded, not billed' : 'billed, not recorded'}: ${Math.abs(d.gapUnits).toLocaleString('en-US')} (${usd(Math.abs(d.gapDollars ?? 0))})` : ''}
                </span>
              </p>
              <Table head={<tr><Th>Person</Th><Th>Billed</Th><Th>Billed units</Th><Th>Recorded</Th><Th>Labor</Th><Th>Margin</Th></tr>}>
                {d.people.map((x) => (
                  <tr key={x.name}>
                    <Td>{x.name}{!x.matched && x.name !== '(unallocated accrual)' && <span className="ml-1 text-xs text-stone">· not in production</span>}</Td>
                    <Td>{usd2(x.billed)}</Td>
                    <Td>{x.billedUnits != null ? x.billedUnits.toLocaleString('en-US') : '—'}</Td>
                    <Td>{x.recorded ? x.recorded.toLocaleString('en-US') : '—'}</Td>
                    <Td>{usd2(x.labor)}</Td>
                    <Td>{usd2(x.billed - x.labor)}</Td>
                  </tr>
                ))}
              </Table>
            </div>
          ))}
        </section>
      ))}

      <p className="text-center text-xs text-stone">
        Billed and labor are the books’ own lines (income, and Contractors &amp; Payroll accrued at month end). Recorded units are from production ({res.productionLabel}).
        Condition reports bill at $19.50 in Dallas and $21 in Atlanta; photos at $5, with a 15+3 package counted as {PHOTO_15_3_WEIGHT} (inferred from the November invoice). Retakes have no invoice line.
        Photo and detail pay is hourly or flat, so margin by person is a guide, not a rate.
      </p>
    </div>
  );
}

function PayableSection({ halfKey, label, result }: { halfKey: string; label: string; result: Awaited<ReturnType<typeof getPayable>> }) {
  const [y, m, h] = halfKey.split('-').map(Number);
  const shift = (d: number) => {
    let idx = (y * 12 + (m - 1)) * 2 + (h - 1) + d;
    const half = (idx % 2) + 1; idx = Math.floor(idx / 2);
    return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}-${half}`;
  };
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl text-ink">Payable per piece</h2>
          <p className="text-sm text-stone">{label} · condition reports, the lower of Connecteam and Manheim’s count.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/crm/operating?h=${shift(-1)}`} className="rounded-full border border-line px-3 py-1.5 text-sm text-stone hover:border-ink">‹ Earlier half</Link>
          <Link href={`/crm/operating?h=${shift(1)}`} className="rounded-full border border-line px-3 py-1.5 text-sm text-stone hover:border-ink">Later half ›</Link>
        </div>
      </div>
      {result.status === 'error' && <Empty>Couldn’t read this half: {result.message}</Empty>}
      {result.status === 'not_configured' && <BooksNote />}
      {result.status === 'ok' && result.locations.length === 0 && <Empty>No condition reports recorded or billed in this half.</Empty>}
      {result.status === 'ok' && result.locations.map((loc) => (
        <div key={loc.location} className="space-y-2">
          <p className="text-sm">
            <span className="font-medium text-ink">{loc.location}</span>
            <span className="text-stone">
              {' '}· {loc.settled ? 'settled to Manheim’s count' : 'provisional: Manheim’s count is not in yet, so pay is Connecteam as recorded'}
              {loc.settled && loc.settleUpUnits > 0 ? ` · ${loc.settleUpUnits.toLocaleString('en-US')} units to settle${loc.settleUpDollars ? ` (${usd2(loc.settleUpDollars)} off the next check)` : ''}` : ''}
            </span>
          </p>
          <Table head={<tr><Th>Person</Th><Th>Connecteam</Th><Th>Manheim</Th><Th>Payable</Th><Th>Settle-up</Th></tr>}>
            {loc.rows.map((r) => (
              <tr key={r.name}>
                <Td>{r.name}{!r.matched && <span className="ml-1 text-xs text-stone">· not in production</span>}</Td>
                <Td>{r.recorded.toLocaleString('en-US')}</Td>
                <Td>{r.billed == null ? '—' : r.billed.toLocaleString('en-US')}</Td>
                <Td>{r.payable.toLocaleString('en-US')}</Td>
                <Td>{r.settleUp > 0 ? `−${r.settleUp.toLocaleString('en-US')}${r.settleUpDollars != null ? ` (−${usd2(r.settleUpDollars)})` : ''}` : '—'}</Td>
              </tr>
            ))}
          </Table>
        </div>
      ))}
    </section>
  );
}
