import Link from 'next/link';
import { accruedShare, clockOnlyPeople, getCurrentProfile, payRoster } from '@/lib/crm/data';
import { asGroup, payDateLabel, payPeriodByIndex, payPeriodContaining, payPeriodLabel, type PayGroup } from '@/lib/crm/pay';
import { CrmHeader, Table, Th, Td, Empty } from '@/components/crm/ui';
import { PayExportButton } from '@/components/crm/PayExportButton';
import { adjustFor, getRunAdjust, rentShare, CR_BONUS_RATE, PENSACOLA_CREW, PENSACOLA_RENT } from '@/lib/crm/payAdjust';
import { setBonillaCrs, setRentDeducted } from '@/lib/crm/payAdjustActions';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default async function PayPage({ searchParams }: { searchParams: Promise<{ run?: string; p?: string; g?: string; saved?: string }> }) {
  const profile = await getCurrentProfile();
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';
  if (!isOwner) {
    return (
      <>
        <CrmHeader title="Pay" />
        <Empty>Payroll is owner/admin-only and isn’t available on your account.</Empty>
      </>
    );
  }

  const sp = await searchParams;
  const now = new Date();
  const todayIso = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;

  // One pay run = one pay date. It pays Group A's period and Group B's period
  // from the week before, together. A run is numbered by its Group A period.
  const currentRun = payPeriodContaining(todayIso, 'A').index;
  const num = (v?: string) => (v != null && /^-?\d+$/.test(v) ? Number(v) : null);
  const run = num(sp.run) ?? (num(sp.p) != null ? num(sp.p)! + (asGroup(sp.g) === 'B' ? 1 : 0) : currentRun);
  const periodA = payPeriodByIndex(run, 'A');
  const periodB = payPeriodByIndex(run - 1, 'B');
  const isCurrent = run === currentRun;
  const sameDate = periodA.payDate === periodB.payDate;
  const periodOf = (g: PayGroup) => (g === 'B' ? periodB : periodA);

  const [rowsA, rowsB, onlyA, onlyB, adj] = await Promise.all([
    payRoster(periodA.start, periodA.end, 'A'),
    payRoster(periodB.start, periodB.end, 'B'),
    clockOnlyPeople(periodA.start, periodA.end),
    clockOnlyPeople(periodB.start, periodB.end),
    getRunAdjust(periodA.payDate),
  ]);
  const clockOnly = [...onlyA, ...onlyB.filter((b) => !onlyA.some((a) => a.name === b.name))];
  // Rent and Bonilla's condition reports are choices saved for this pay date.
  const active = [...rowsA, ...rowsB]
    .map((r) => {
      const a = adjustFor(r.name, adj);
      return a ? { ...r, adjust: a.amount, adjustNote: a.note, total: Math.round((r.total + a.amount) * 100) / 100 } : { ...r, adjust: 0, adjustNote: '' };
    })
    .filter((r) => r.hours > 0 || r.units > 0 || r.total !== 0 || (r.salaryFull ?? 0) > 0)
    .sort((x, y) => y.total - x.total || x.name.localeCompare(y.name));
  const totals = active.reduce(
    (a, r) => ({ hours: a.hours + r.hours, units: a.units + r.units, hourlyPay: a.hourlyPay + r.hourlyPay, unitPay: a.unitPay + r.unitPay, salaryPay: a.salaryPay + r.salaryPay, adjust: a.adjust + r.adjust, total: a.total + r.total }),
    { hours: 0, units: 0, hourlyPay: 0, unitPay: 0, salaryPay: 0, adjust: 0, total: 0 },
  );
  const anyAdjust = active.some((r) => r.adjust !== 0);
  const saved = sp.saved;
  const crewOnRun = active.filter((r) => PENSACOLA_CREW.includes(r.name)).length;
  const anySalary = active.some((r) => r.salaryPay > 0 || (r.salaryFull ?? 0) > 0);
  const accrualA = accruedShare(periodA.start, periodA.end);
  const accrualB = accruedShare(periodB.start, periodB.end);
  const open = accrualA.day < accrualA.days || accrualB.day < accrualB.days;
  const openFor = (g: PayGroup) => (g === 'B' ? accrualB.day < accrualB.days : accrualA.day < accrualA.days);
  const sub = (g: PayGroup) => active.filter((r) => (r.payroll_group ?? 'A') === g).reduce((t, r) => t + r.total, 0);
  const detailHref = (r: { staff_id: string; payroll_group: PayGroup }) => `/crm/pay/${r.staff_id}?g=${r.payroll_group ?? 'A'}&p=${(r.payroll_group ?? 'A') === 'B' ? run - 1 : run}`;
  const progress = (g: PayGroup) => {
    const a = g === 'B' ? accrualB : accrualA;
    return a.day <= 0 ? 'not started' : a.day < a.days ? `day ${a.day} of ${a.days}` : 'finished';
  };

  return (
    <div className="mx-auto max-w-5xl">
      <CrmHeader title="Pay" />

      {/* Pay date selector */}
      <div className="mb-3 flex items-center justify-center gap-2">
        <Link href={`/crm/pay?run=${run - 1}`} aria-label="Earlier pay date" className="shrink-0 rounded-full border border-line px-3 py-2 text-sm text-stone hover:border-ink">‹<span className="hidden sm:inline"> Earlier</span></Link>
        <div className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-2 text-center sm:flex-none sm:px-8">
          <span className="block text-[11px] uppercase tracking-wider text-stone">Pay date{isCurrent ? ' · building now' : ''}</span>
          <span className="block font-display text-lg text-ink">{payDateLabel(periodA)}</span>
        </div>
        <Link
          href={`/crm/pay?run=${run + 1}`}
          aria-label="Later pay date"
          aria-disabled={isCurrent}
          className={'shrink-0 rounded-full border border-line px-3 py-2 text-sm ' + (isCurrent ? 'pointer-events-none opacity-30' : 'text-stone hover:border-ink')}
        ><span className="hidden sm:inline">Later </span>›</Link>
      </div>

      {/* What this pay date covers */}
      <div className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(['A', 'B'] as PayGroup[]).map((g) => (
          <div key={g} className="rounded-2xl border border-line bg-white px-4 py-3 text-center text-sm">
            <span className="font-medium text-ink">Group {g}</span>
            <span className="text-stone"> · worked {payPeriodLabel(periodOf(g))}</span>
            <span className="block text-xs text-stone">
              {progress(g)} · {usd(sub(g))}{openFor(g) ? ' so far' : ''}
              {!sameDate ? ` · paid ${payDateLabel(periodOf(g))}` : ''}
            </span>
          </div>
        ))}
      </div>

      {/* Choices for this pay date */}
      <section id="this-pay-date" className="mb-5 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <h2 className="text-center font-display text-lg">For this pay date</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line p-4 text-center">
            <p className="font-medium text-ink">Pensacola rent</p>
            <p className="mt-1 text-sm text-stone">
              {adj.rent
                ? `Deducted: ${usd(rentShare())} off each of the ${PENSACOLA_CREW.length} Pensacola checks (${usd(PENSACOLA_RENT)} in all).`
                : `Not deducted on this pay date. Deducting takes ${usd(rentShare())} off each of the ${PENSACOLA_CREW.length} Pensacola checks.`}
            </p>
            <form action={setRentDeducted} className="mt-3">
              <input type="hidden" name="payDate" value={periodA.payDate} />
              <input type="hidden" name="run" value={run} />
              <input type="hidden" name="on" value={adj.rent ? '0' : '1'} />
              <button
                type="submit"
                className={'w-full rounded-full px-5 py-3 text-sm font-semibold transition-colors sm:w-auto ' + (adj.rent ? 'border border-line text-ink hover:border-tulip' : 'bg-tulip text-[#08131A] hover:bg-tulip-dark')}
              >
                {adj.rent ? 'Put the rent back' : 'Deduct rent'}
              </button>
            </form>
            {adj.rent && crewOnRun < PENSACOLA_CREW.length && <p className="mt-2 text-xs text-[#FBBF24]">Only {crewOnRun} of the {PENSACOLA_CREW.length} Pensacola crew are on this pay date.</p>}
          </div>

          <div className="rounded-xl border border-line p-4 text-center">
            <p className="font-medium text-ink">Bonilla’s condition reports</p>
            <p className="mt-1 text-sm text-stone">
              {adj.bonillaCrs > 0
                ? `${adj.bonillaCrs} × ${usd(CR_BONUS_RATE)} = ${usd(adj.bonillaCrs * CR_BONUS_RATE)}, added to his check.`
                : `Enter how many he is paid for on this date. Each one adds ${usd(CR_BONUS_RATE)}.`}
            </p>
            <form action={setBonillaCrs} className="mt-3 flex items-center justify-center gap-2">
              <input type="hidden" name="payDate" value={periodA.payDate} />
              <input type="hidden" name="run" value={run} />
              <label htmlFor="bonilla-crs" className="sr-only">Number of condition reports</label>
              <input
                id="bonilla-crs"
                name="crs"
                type="number"
                inputMode="numeric"
                min={0}
                max={5000}
                step={1}
                defaultValue={adj.bonillaCrs || ''}
                placeholder="0"
                className="w-24 rounded-full border border-line bg-transparent px-4 py-3 text-center text-sm tabular-nums text-ink placeholder:text-stone focus:border-tulip focus:outline-none"
              />
              <button type="submit" className="rounded-full bg-tulip px-5 py-3 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark">Save</button>
            </form>
          </div>
        </div>
        {saved === 'rent-on' && <p role="status" className="mt-3 text-center text-sm text-[#34D399]">Rent deducted.</p>}
        {saved === 'rent-off' && <p role="status" className="mt-3 text-center text-sm text-[#34D399]">Rent put back.</p>}
        {saved === 'crs' && <p role="status" className="mt-3 text-center text-sm text-[#34D399]">Condition reports saved.</p>}
        {saved === 'crs-bad' && <p role="alert" className="mt-3 text-center text-sm text-[#F87171]">Enter a whole number of condition reports, 0 or more.</p>}
      </section>

      {/* Headline totals */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label={open ? 'Earned so far' : 'Total pay'} value={usd(totals.total)} />
        <Kpi label="Hours" value={String(Math.round(totals.hours * 10) / 10)} />
        <Kpi label="Units" value={totals.units.toLocaleString('en-US')} />
        <Kpi label="People paid" value={String(active.length)} />
      </div>

      <div className="mb-4 flex justify-center sm:justify-end">
        <PayExportButton
          rows={active.map((r) => ({ ...r, periodStart: periodOf(r.payroll_group ?? 'A').start, periodEnd: periodOf(r.payroll_group ?? 'A').end }))}
          periodStart={periodB.start < periodA.start ? periodB.start : periodA.start}
          periodEnd={periodA.end > periodB.end ? periodA.end : periodB.end}
          payDate={periodA.payDate}
          group="A-and-B"
        />
      </div>

      {active.length > 0 && (
        <p className="mb-3 text-center text-sm text-stone">Tap a person to see their hours and units, day by day.</p>
      )}

      {active.length === 0 ? (
        <Empty>No hours or units logged for this pay date yet.</Empty>
      ) : (
        <>
          {/* Phones: one card per person. The whole card is a plain link, so a tap
              anywhere on it opens that person's days. Plain links cannot be held up
              by anything else the page is doing. */}
          <ul className="space-y-3 sm:hidden">
            {active.map((r) => (
              <li key={r.staff_id}>
                <a href={detailHref(r)} className="block rounded-2xl border border-line bg-white p-4 active:border-tulip">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-base font-medium text-ink">{r.name}</span>
                      <span className="block text-xs text-stone">
                        Group {r.payroll_group ?? 'A'} · {[r.hourly_rate != null ? `${usd(r.hourly_rate)}/hr` : null, r.unit_rate != null ? `${usd(r.unit_rate)}/unit` : null, r.salary_per_check != null ? `${usd(r.salary_per_check)}/check` : null].filter(Boolean).join(' · ') || 'no rate set'}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-display text-lg tabular-nums text-ink">{usd(r.total)}</span>
                      {openFor(r.payroll_group ?? 'A') && <span className="block text-[11px] text-stone">so far</span>}
                    </span>
                  </span>
                  <span className="mt-3 block space-y-1 border-t border-line pt-3 text-sm">
                    {r.hours > 0 && <span className="flex justify-between gap-3"><span className="text-stone">{r.hours} hours</span><span className="tabular-nums text-ink">{r.hourly_rate != null ? usd(r.hourlyPay) : 'not paid hourly'}</span></span>}
                    {r.units > 0 && <span className="flex justify-between gap-3"><span className="text-stone">{r.units.toLocaleString('en-US')} units</span><span className="tabular-nums text-ink">{r.unit_rate != null ? usd(r.unitPay) : 'not paid per unit'}</span></span>}
                    {(r.salaryFull ?? 0) > 0 && <span className="flex justify-between gap-3"><span className="text-stone">Fixed pay{openFor(r.payroll_group ?? 'A') && r.salaryPay !== r.salaryFull ? ` (of ${usd(r.salaryFull ?? 0)})` : ''}</span><span className="tabular-nums text-ink">{usd(r.salaryPay)}</span></span>}
                    {r.adjust !== 0 && <span className="flex justify-between gap-3"><span className="text-stone">{r.adjustNote.charAt(0).toUpperCase() + r.adjustNote.slice(1)}</span><span className="tabular-nums text-ink">{usd(r.adjust)}</span></span>}
                  </span>
                  <span className="mt-3 block rounded-full bg-tulip px-4 py-2.5 text-center text-sm font-semibold text-[#08131A]">See each day ›</span>
                </a>
              </li>
            ))}
            <li className="rounded-2xl border border-line bg-blush/20 p-4">
              <span className="flex items-center justify-between gap-3">
                <span className="font-medium text-ink">Total, Groups A + B</span>
                <span className="font-display text-lg tabular-nums text-ink">{usd(totals.total)}</span>
              </span>
              <span className="mt-1 block text-xs text-stone">{Math.round(totals.hours * 10) / 10} hours · {totals.units.toLocaleString('en-US')} units · {active.length} people</span>
            </li>
          </ul>

          <div className="hidden sm:block">
        <Table
          head={
            <tr>
              <Th>Worker</Th>
              <Th>Group</Th>
              <Th>Hours</Th>
              <Th>Hourly $</Th>
              <Th>Units</Th>
              <Th>Unit $</Th>
              {anySalary && <Th>Fixed $</Th>}
              {anyAdjust && <Th>Adjust $</Th>}
              <Th>Total</Th>
            </tr>
          }
        >
          {active.map((r) => (
            <tr key={r.staff_id} className="hover:bg-blush/30">
              <Td>
                <a href={detailHref(r)} className="font-medium text-tulip hover:underline">{r.name}</a>
                <div className="text-xs text-stone">
                  {[r.hourly_rate != null ? `${usd(r.hourly_rate)}/hr` : null, r.unit_rate != null ? `${usd(r.unit_rate)}/unit` : null, r.salary_per_check != null ? `${usd(r.salary_per_check)}/check` : null].filter(Boolean).join(' · ') || 'no rate set'}
                </div>
                <a href={detailHref(r)} className="mt-2 inline-block rounded-full border border-tulip/60 px-3 py-1.5 text-xs font-medium text-tulip transition-colors hover:bg-tulip/10">See each day ›</a>
              </Td>
              <Td>{r.payroll_group ?? 'A'}</Td>
              <Td><a href={detailHref(r)} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{r.hours}</a></Td>
              <Td>{usd(r.hourlyPay)}</Td>
              <Td><a href={detailHref(r)} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{r.units.toLocaleString('en-US')}</a></Td>
              <Td>{usd(r.unitPay)}</Td>
              {anySalary && <Td>{r.salaryPay || r.salaryFull ? <>{usd(r.salaryPay)}{openFor(r.payroll_group ?? 'A') && r.salaryFull ? <span className="block text-xs text-stone">of {usd(r.salaryFull)}</span> : null}</> : '—'}</Td>}
              {anyAdjust && <Td>{r.adjust ? <>{usd(r.adjust)}<span className="block text-xs text-stone">{r.adjustNote}</span></> : '—'}</Td>}
              <Td><span className="font-medium tabular-nums text-ink">{usd(r.total)}</span></Td>
            </tr>
          ))}
          <tr className="border-t-2 border-line bg-blush/20 font-medium">
            <Td>Total</Td>
            <Td>A + B</Td>
            <Td>{Math.round(totals.hours * 10) / 10}</Td>
            <Td>{usd(totals.hourlyPay)}</Td>
            <Td>{totals.units.toLocaleString('en-US')}</Td>
            <Td>{usd(totals.unitPay)}</Td>
            {anySalary && <Td>{usd(totals.salaryPay)}</Td>}
            {anyAdjust && <Td>{usd(totals.adjust)}</Td>}
            <Td><span className="tabular-nums text-ink">{usd(totals.total)}</span></Td>
          </tr>
        </Table>
          </div>
        </>
      )}

      {clockOnly.length > 0 && (
        <div className="mt-4 rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-4 text-center text-sm text-ink">
          <p className="font-medium">On the time clock, but not on the Team page</p>
          <p className="mt-1 text-stone">
            {clockOnly.map((c) => `${c.name} (${c.hours} hrs)`).join(', ')}. Add them on the Team page with a rate and a pay group so their pay shows here.
          </p>
        </div>
      )}

      <p className="mt-4 text-center text-xs text-stone">
        Everyone paid on this date, Groups A and B together. Hours come from the Connecteam time clock and units from the production log. Tap a person, or their hours or units, to see each day. Rates and groups are set on the Team page.
      </p>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 text-center">
      <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums text-ink">{value}</p>
    </div>
  );
}
