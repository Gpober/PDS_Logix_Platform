import Link from 'next/link';
import { accruedShare, clockOnlyPeople, getCurrentProfile, payRoster } from '@/lib/crm/data';
import { asGroup, payDateLabel, payPeriodByIndex, payPeriodContaining, payPeriodLabel, type PayGroup } from '@/lib/crm/pay';
import { CrmHeader, Table, Th, Td, Empty } from '@/components/crm/ui';
import { PayExportButton } from '@/components/crm/PayExportButton';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default async function PayPage({ searchParams }: { searchParams: Promise<{ p?: string; g?: string }> }) {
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
  const group: PayGroup = asGroup(sp.g);
  const now = new Date();
  const todayIso = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const current = payPeriodContaining(todayIso, group);
  const idx = sp.p != null && /^-?\d+$/.test(sp.p) ? Number(sp.p) : current.index;
  const period = payPeriodByIndex(idx, group);
  const isCurrent = idx === current.index;

  const [rows, clockOnly] = await Promise.all([payRoster(period.start, period.end, group), clockOnlyPeople(period.start, period.end)]);
  const active = rows.filter((r) => r.hours > 0 || r.units > 0 || r.total > 0 || (r.salaryFull ?? 0) > 0);
  const totals = active.reduce(
    (a, r) => ({ hours: a.hours + r.hours, units: a.units + r.units, hourlyPay: a.hourlyPay + r.hourlyPay, unitPay: a.unitPay + r.unitPay, salaryPay: a.salaryPay + r.salaryPay, total: a.total + r.total }),
    { hours: 0, units: 0, hourlyPay: 0, unitPay: 0, salaryPay: 0, total: 0 },
  );
  const anySalary = active.some((r) => r.salaryPay > 0 || (r.salaryFull ?? 0) > 0);
  const accrual = accruedShare(period.start, period.end);
  const open = accrual.day < accrual.days;

  const groupTab = (g: PayGroup) => (
    <Link
      href={`/crm/pay?g=${g}`}
      className={'rounded-full px-4 py-1.5 text-sm font-medium transition-colors ' + (group === g ? 'bg-tulip text-ivory' : 'bg-white text-stone hover:text-ink border border-line')}
    >
      Group {g}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <CrmHeader title="Pay" />

      {/* Group tabs */}
      <div className="mb-4 flex items-center justify-center gap-2">
        {groupTab('A')}
        {groupTab('B')}
      </div>

      {/* Period selector + pay date */}
      <div className="mb-2 flex items-center justify-center gap-2">
        <Link href={`/crm/pay?g=${group}&p=${idx - 1}`} className="rounded-full border border-line px-3 py-1.5 text-sm text-stone hover:border-ink">‹ Prev</Link>
        <div className="min-w-[16rem] rounded-full border border-line bg-white px-4 py-1.5 text-center text-sm">
          <span className="text-ink">{payPeriodLabel(period)}</span>
          {isCurrent && <span className="ml-2 text-xs text-tulip">current</span>}
        </div>
        <Link
          href={`/crm/pay?g=${group}&p=${idx + 1}`}
          aria-disabled={isCurrent}
          className={'rounded-full border border-line px-3 py-1.5 text-sm ' + (isCurrent ? 'pointer-events-none opacity-30' : 'text-stone hover:border-ink')}
        >Next ›</Link>
      </div>
      <p className="mb-5 text-center text-xs text-stone">
        Thursday–Wednesday · paid {payDateLabel(period)}
        {open && accrual.day > 0 ? ` · day ${accrual.day} of ${accrual.days}, building up as hours and units come in` : ''}
      </p>

      {/* Headline totals */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label={open ? 'Earned so far' : 'Total pay'} value={usd(totals.total)} />
        <Kpi label="Hours" value={String(Math.round(totals.hours * 10) / 10)} />
        <Kpi label="Units" value={totals.units.toLocaleString('en-US')} />
        <Kpi label="People paid" value={String(active.length)} />
      </div>

      <div className="mb-4 flex justify-end">
        <PayExportButton rows={active} periodStart={period.start} periodEnd={period.end} payDate={period.payDate} group={group} />
      </div>

      {active.length === 0 ? (
        <Empty>No hours or units logged for Group {group} in this pay period yet.</Empty>
      ) : (
        <Table
          head={
            <tr>
              <Th>Worker</Th>
              <Th>Hours</Th>
              <Th>Hourly $</Th>
              <Th>Units</Th>
              <Th>Unit $</Th>
              {anySalary && <Th>Salary $</Th>}
              <Th>Total</Th>
            </tr>
          }
        >
          {active.map((r) => (
            <tr key={r.staff_id} className="hover:bg-blush/30">
              <Td>
                <Link href={`/crm/pay/${r.staff_id}?g=${group}&p=${idx}`} className="font-medium text-ink hover:text-tulip hover:underline">{r.name}</Link>
                <div className="text-xs text-stone">
                  {[r.hourly_rate != null ? `${usd(r.hourly_rate)}/hr` : null, r.unit_rate != null ? `${usd(r.unit_rate)}/unit` : null, r.salary_per_check != null ? `${usd(r.salary_per_check)}/check` : null].filter(Boolean).join(' · ') || 'no rate set'}
                </div>
              </Td>
              <Td><Link href={`/crm/pay/${r.staff_id}?g=${group}&p=${idx}`} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{r.hours}</Link></Td>
              <Td>{usd(r.hourlyPay)}</Td>
              <Td><Link href={`/crm/pay/${r.staff_id}?g=${group}&p=${idx}`} className="underline decoration-dotted underline-offset-4 hover:text-tulip">{r.units.toLocaleString('en-US')}</Link></Td>
              <Td>{usd(r.unitPay)}</Td>
              {anySalary && <Td>{r.salaryPay || r.salaryFull ? <>{usd(r.salaryPay)}{open && r.salaryFull ? <span className="block text-xs text-stone">of {usd(r.salaryFull)}</span> : null}</> : '—'}</Td>}
              <Td><span className="font-medium tabular-nums text-ink">{usd(r.total)}</span></Td>
            </tr>
          ))}
          <tr className="border-t-2 border-line bg-blush/20 font-medium">
            <Td>Total</Td>
            <Td>{Math.round(totals.hours * 10) / 10}</Td>
            <Td>{usd(totals.hourlyPay)}</Td>
            <Td>{totals.units.toLocaleString('en-US')}</Td>
            <Td>{usd(totals.unitPay)}</Td>
            {anySalary && <Td>{usd(totals.salaryPay)}</Td>}
            <Td><span className="tabular-nums text-ink">{usd(totals.total)}</span></Td>
          </tr>
        </Table>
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
        Hours come from the Connecteam time clock and units from the production log, for pay Group {group}. Tap a person, or their hours or units, to see each day. Rates and groups are set on the Team page.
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
