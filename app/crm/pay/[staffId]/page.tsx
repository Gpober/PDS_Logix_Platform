import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCurrentProfile, getStaff, payDays } from '@/lib/crm/data';
import { asGroup, payDateLabel, payPeriodByIndex, payPeriodContaining, payPeriodLabel } from '@/lib/crm/pay';
import { SERVICE_LABELS } from '@/lib/crm/types';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { adjustFor, getRunAdjust } from '@/lib/crm/payAdjust';

export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const serviceLabel = (s: string | null) => (s && (SERVICE_LABELS as Record<string, string>)[s]) || s || 'Unit';
const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const clockTime = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
const hrs = (n: number) => `${Math.round(n * 100) / 100} hr${n === 1 ? '' : 's'}`;

export default async function PayDetailPage({ params, searchParams }: {
  params: Promise<{ staffId: string }>;
  searchParams: Promise<{ g?: string; p?: string }>;
}) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (<><CrmHeader title="Pay" /><Empty>Payroll is owner/admin-only.</Empty></>);
  }

  const { staffId } = await params;
  const sp = await searchParams;
  const staff = await getStaff(staffId);
  if (!staff) notFound();

  const group = asGroup(sp.g ?? staff.payroll_group);
  const now = new Date();
  const todayIso = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const current = payPeriodContaining(todayIso, group);
  const idx = sp.p != null && /^-?\d+$/.test(sp.p) ? Number(sp.p) : current.index;
  const period = payPeriodByIndex(idx, group);

  const [pay, runAdj] = await Promise.all([payDays(staff, period.start, period.end), getRunAdjust(period.payDate)]);
  const adjust = adjustFor(staff.name, runAdj);
  const grand = Math.round((pay.total + (adjust?.amount ?? 0)) * 100) / 100;
  const hourly = staff.hourly_rate != null;
  const piece = staff.unit_rate != null;
  const longDay = (h: number) => h > 14;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 text-center">
        <Link href={`/crm/pay?run=${group === 'B' ? idx + 1 : idx}`} className="text-sm text-tulip hover:underline">Back to pay</Link>
      </div>

      <div className="mb-1 text-center">
        <h1 className="font-display text-2xl text-ink">{staff.name}</h1>
        <p className="text-sm text-stone">
          {[staff.title, `Group ${group}`].filter(Boolean).join(' · ')}
        </p>
      </div>
      <p className="mb-6 text-center text-xs text-stone">{payPeriodLabel(period)} · paid {payDateLabel(period)}</p>

      {/* Pay summary */}
      <div className="mb-6 rounded-2xl border border-line bg-white p-5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs uppercase tracking-wider text-stone">{pay.periodDay < pay.periodDays ? 'Earned so far' : 'Period pay'}</span>
          <span className="font-display text-3xl tabular-nums text-ink">{usd(grand)}</span>
        </div>
        <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
          <Row label={`${hrs(pay.hours)}${hourly ? ` × ${usd(staff.hourly_rate ?? 0)}` : ' · not paid by the hour'}`} value={hourly ? usd(pay.hourlyPay) : '—'} />
          <Row label={`${pay.units.toLocaleString('en-US')} units${piece ? ` × ${usd(staff.unit_rate ?? 0)}` : ' · not paid by the unit'}`} value={piece ? usd(pay.unitPay) : '—'} />
          {pay.salaryFull > 0 && (
            <Row
              label={pay.periodDay < pay.periodDays ? `Fixed pay, day ${pay.periodDay} of ${pay.periodDays} · ${usd(pay.salaryFull)} for the full check` : 'Fixed pay for the check'}
              value={usd(pay.salaryPay)}
            />
          )}
          {adjust && <Row label={adjust.note.charAt(0).toUpperCase() + adjust.note.slice(1)} value={usd(adjust.amount)} />}
        </div>
      </div>

      {!pay.clockOk && (
        <p role="alert" className="mb-4 rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-4 text-center text-sm text-ink">
          Hours could not be read just now: {pay.clockMessage ?? 'Connecteam did not answer.'} Units below are still right. Reload to try again.
        </p>
      )}
      {pay.clockOk && !pay.clockMatched && (
        <p className="mb-4 rounded-2xl border border-line p-4 text-center text-sm text-stone">
          No one named {staff.name} was found on the Connecteam time clock, so no hours show. If they do clock in, check that the name here matches their name in Connecteam.
        </p>
      )}

      <h2 className="mb-1 text-center font-display text-lg">Day by day</h2>
      <p className="mb-3 text-center text-xs text-stone">Tap a day to see the punches and the units behind it.</p>
      {pay.days.length === 0 ? (
        <Empty>No hours or units in this period yet.</Empty>
      ) : (
        <ul className="space-y-2">
          {pay.days.map((d) => (
            <li key={d.date}>
              <details className="group rounded-2xl border border-line bg-white open:border-tulip/50">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{dayLabel(d.date)}</span>
                    <span className={'block text-xs ' + (longDay(d.hours) ? 'text-[#F87171]' : 'text-stone')}>
                      {[d.hours > 0 ? hrs(d.hours) : null, d.units > 0 ? `${d.units} unit${d.units === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}
                      {longDay(d.hours) ? ' · unusually long, check for a missed clock-out' : ''}
                    </span>
                  </span>
                  {(hourly || piece) && <span className="shrink-0 font-medium tabular-nums text-ink">{usd(d.total)}</span>}
                  <span aria-hidden className="shrink-0 text-stone transition-transform group-open:rotate-90">›</span>
                </summary>

                <div className="space-y-4 border-t border-line px-4 py-4 text-sm">
                  <div>
                    <p className="mb-1.5 text-xs uppercase tracking-wider text-stone">
                      Hours{hourly && d.hours > 0 ? ` · ${hrs(d.hours)} × ${usd(staff.hourly_rate ?? 0)} = ${usd(d.hourlyPay)}` : ''}
                    </p>
                    {d.punches.length === 0 ? (
                      <p className="text-stone">{d.hours > 0 ? `${hrs(d.hours)} on the time clock.` : 'No punch on the time clock this day.'}</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {d.punches.map((p, i) => (
                          <li key={i} className="flex items-start justify-between gap-3">
                            <span className="text-ink">
                              {clockTime(p.in, p.timezone)} to {p.out ? clockTime(p.out, p.timezone) : <span className="text-[#FBBF24]">still clocked in</span>}
                              {p.address ? <span className="block text-xs text-stone">{p.address}</span> : null}
                            </span>
                            {p.out ? <span className="shrink-0 tabular-nums text-stone">{hrs((new Date(p.out).getTime() - new Date(p.in).getTime()) / 3_600_000)}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                    {d.punches.length > 0 && <p className="mt-1.5 text-xs text-stone">Paid hours for the day are Connecteam’s figure, after any unpaid break.</p>}
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs uppercase tracking-wider text-stone">
                      Units{piece && d.units > 0 ? ` · ${d.units} × ${usd(staff.unit_rate ?? 0)} = ${usd(d.unitPay)}` : d.units > 0 ? ` · ${d.units}` : ''}
                    </p>
                    {d.entries.length === 0 ? (
                      <p className="text-stone">No units logged this day.</p>
                    ) : (
                      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {d.entries.map((e) => {
                          const vehicle = [e.vehicle_year, e.model_type].filter(Boolean).join(' ');
                          return (
                            <li key={e.id} className="rounded-lg border border-line px-3 py-2">
                              <p className="truncate text-ink">{serviceLabel(e.service_type)} <span className="text-stone">· {e.location}</span></p>
                              <p className="truncate text-xs text-stone">
                                {[e.submitted_at ? clockTime(e.submitted_at, 'America/Chicago') : null, vehicle || null, e.vin_last6 ? `VIN …${e.vin_last6}` : null].filter(Boolean).join(' · ')}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-center text-xs text-stone">
        Hours come from the Connecteam time clock. Units come from the production log. Rates are set on the Team page.
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-stone">{label}</span>
      <span className="tabular-nums text-ink">{value}</span>
    </div>
  );
}
