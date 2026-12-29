import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { buildCashForecast, listForecastAdjustments } from '@/lib/crm/forecast';
import { addForecastAdjustment, deleteForecastAdjustment, setAnchorOverride } from '@/lib/crm/actions';
import { createServerSupabase } from '@/lib/supabase/server';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { CashSheetSync } from '@/components/crm/CashSheetSync';
import { detailHref } from '@/lib/crm/finLinks';
import { fetchPlan, fridayOf, withSheetOuts, PLAN_SHEET_URL } from '@/lib/crm/excelPlan';
import { ExcelPlanPush } from '@/components/crm/ExcelPlanPush';

export const dynamic = 'force-dynamic';

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
const usd2 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const fdate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export default async function CashflowPage({ searchParams }: { searchParams: Promise<{ weeks?: string; google?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (<><CrmHeader title="Cash Flow" /><Empty>Cash forecasting is owner/admin-only.</Empty></>);
  }

  const sp = await searchParams;
  const weeks = sp.weeks === '13' ? 13 : sp.weeks === '26' ? 26 : 8;
  const supabase = await createServerSupabase();
  const [f0, adjustments, settingsRes, plan] = await Promise.all([
    buildCashForecast({ weeks }),
    listForecastAdjustments(),
    supabase.from('forecast_settings').select('google_sheet_url, sheet_synced_at').eq('id', 'singleton').maybeSingle(),
    fetchPlan(),
  ]);
  // Money out follows the owner's sheet: its non-payroll lines are added to the platform's own.
  const f = plan.ok ? withSheetOuts(f0, plan.weeks) : f0;
  const planByFriday = new Map((plan.ok ? plan.weeks : []).map((w) => [fridayOf(w.sunday), w]));
  const settings = (settingsRes.data as { google_sheet_url: string | null; sheet_synced_at: string | null } | null) ?? null;

  const maxBal = Math.max(1, ...f.weeks.map((w) => Math.abs(w.endingBalance)), Math.abs(f.anchor.balance));
  const lowNegative = f.lowPoint.balance < 0;
  const sourceLabel = f.anchor.source === 'plaid' ? 'live bank (Plaid)' : f.anchor.source === 'manual' ? 'set manually' : 'the books';

  // Biggest drivers across the horizon.
  const allItems = f.weeks.flatMap((w) => w.items.map((it) => ({ ...it, weekEnd: w.weekEnd })));
  const topAr = allItems.filter((i) => i.kind === 'ar').sort((a, b) => b.amount - a.amount).slice(0, 5);
  const payrolls = allItems.filter((i) => i.kind === 'payroll').sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <CrmHeader title="Cash Flow" />
      {sp.google === 'connected' && <p className="rounded-xl border border-[#4ADE80]/40 bg-[#4ADE80]/10 p-2 text-center text-sm text-ink">Google connected. Create a forecast sheet below.</p>}
      {sp.google === 'error' && <p className="rounded-xl border border-[#F87171]/40 bg-[#F87171]/10 p-2 text-center text-sm text-ink">Couldn’t connect Google. Try again.</p>}
      <p className="-mt-4 text-center text-sm text-stone">
        Starting from last Friday’s cash ({sourceLabel}), rolled forward with real invoices in and payroll out.
      </p>

      {f.cashThrough && (
        <p className="-mt-3 text-center text-xs text-stone">
          Bank activity is posted to the books through {fdate(f.cashThrough)}. Anything after that isn’t in the cash balance yet — type last Friday’s real bank balance below to correct it.
        </p>
      )}
      {f.notes.map((n, i) => (
        <p key={i} className="rounded-2xl border border-[#FBBF24]/50 bg-[#FBBF24]/10 p-3 text-center text-xs text-ink">{n}</p>
      ))}

      {/* Anchor + horizon */}
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <div className="rounded-2xl border border-line bg-white px-5 py-4 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-stone">Cash on hand · Fri {fdate(f.anchor.date)}</p>
          {f.anchor.source === 'books'
            ? <Link href={detailHref({ types: ['Bank'], title: `Cash in the bank accounts as of ${f.anchor.date}`, norm: 'debit', to: f.anchor.date, back: 'forecast' })} title="See the entries behind this number" className="font-display text-3xl tabular-nums text-ink underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(f.anchor.balance)}</Link>
            : <p className="font-display text-3xl tabular-nums text-ink">{usd2(f.anchor.balance)}</p>}
          <p className="text-[11px] text-stone">
            {f.anchor.needsEntry ? 'Type last Friday’s balance below to start' : f.anchor.source === 'manual' ? 'entered manually' : `from ${sourceLabel}`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-stone">Horizon:</span>
          {[8, 13, 26].map((w) => (
            <Link key={w} href={`/crm/cashflow?weeks=${w}`}
              className={'rounded-full px-3 py-1.5 ' + (weeks === w ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink')}>
              {w}w
            </Link>
          ))}
        </div>
      </div>

      {/* Type last Friday's end-of-day bank balance — locks for the week, resets Saturday */}
      <form action={setAnchorOverride} className={'flex flex-wrap items-end gap-3 rounded-2xl border p-4 text-sm ' + (f.anchor.needsEntry ? 'border-tulip/50 bg-blush/30' : 'border-line bg-white')}>
        <label className="block min-w-[200px] flex-1">
          <span className="mb-1 block text-xs text-stone">Last Friday’s ending bank balance (Fri {fdate(f.anchor.date)})</span>
          <input name="anchor_override" type="number" inputMode="decimal" step="0.01" defaultValue={f.anchor.source === 'manual' ? f.anchor.balance : ''} placeholder="e.g. 92885.90"
            className="w-full rounded-xl border border-line bg-ivory px-3 py-2.5 text-ink outline-none focus:border-tulip" />
        </label>
        <button className="rounded-full bg-tulip px-5 py-2.5 text-ivory hover:bg-tulip-dark">Save Friday balance</button>
        <p className="w-full text-[11px] text-stone">Locks for the week and resets to a fresh entry next Saturday. Save blank to clear and use the live/auto balance.</p>
      </form>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Projected low" value={usd(f.lowPoint.balance)} sub={`wk of ${fdate(f.lowPoint.weekEnd)}`} bad={lowNegative} href="#weeks" />
        <Kpi label={`In · ${weeks}w`} value={usd(f.totalIn)} href="#weeks" />
        <Kpi label={`Out · ${weeks}w`} value={usd(f.totalOut)} href="#weeks" />
        <Kpi label={`End · ${fdate(f.weeks[f.weeks.length - 1].weekEnd)}`} value={usd(f.weeks[f.weeks.length - 1].endingBalance)} bad={f.weeks[f.weeks.length - 1].endingBalance < 0} href="#weeks" />
      </div>

      {lowNegative && (
        <div className="rounded-2xl border border-[#F87171]/40 bg-[#F87171]/10 p-4 text-sm text-ink">
          ⚠︎ Cash is projected to go <span className="font-medium text-[#B91C1C]">negative</span> the week of {fdate(f.lowPoint.weekEnd)} ({usd2(f.lowPoint.balance)}). Pull invoices forward or plan the gap.
        </div>
      )}

      {/* Ending-balance bars */}
      <div className="rounded-2xl border border-line bg-white p-5">
        <p className="mb-4 text-xs uppercase tracking-wider text-stone">Projected balance by week</p>
        <div className="flex items-end gap-1.5" style={{ height: 140 }}>
          {f.weeks.map((w) => {
            const h = Math.max(4, Math.round((Math.abs(w.endingBalance) / maxBal) * 120));
            const neg = w.endingBalance < 0;
            return (
              <div key={w.index} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${fdate(w.weekEnd)}: ${usd2(w.endingBalance)}`}>
                <div className={'w-full rounded-t ' + (neg ? 'bg-[#F87171]' : 'bg-tulip')} style={{ height: h }} />
                <span className="text-[9px] text-stone">{fdate(w.weekEnd).replace(' ', ' ')}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Week table */}
      <div id="weeks" className="scroll-mt-4 overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-stone">
            <tr><th className="px-4 py-3 font-medium">Week ending</th><th className="px-4 py-3 font-medium">In</th><th className="px-4 py-3 font-medium">Out</th><th className="px-4 py-3 font-medium">(payroll)</th><th className="px-4 py-3 font-medium">Net</th><th className="px-4 py-3 font-medium">Ending</th></tr>
          </thead>
          <tbody>
            {f.weeks.map((w) => (
              <tr key={w.index} className="border-t border-line">
                <td className="px-4 py-2.5 text-ink">{fdate(w.weekEnd)}</td>
                <td className="px-4 py-2.5 tabular-nums text-[#3E9B4F]">{w.inflow ? usd(w.inflow) : '—'}</td>
                <td className="px-4 py-2.5 tabular-nums text-stone">{w.outflow ? usd(w.outflow) : '—'}</td>
                <td className="px-4 py-2.5 tabular-nums text-stone">{w.payroll ? usd(w.payroll) : '—'}</td>
                <td className={'px-4 py-2.5 tabular-nums ' + (w.net < 0 ? 'text-[#B91C1C]' : 'text-ink')}>{usd(w.net)}</td>
                <td className={'px-4 py-2.5 font-medium tabular-nums ' + (w.endingBalance < 0 ? 'text-[#B91C1C]' : 'text-ink')}>{usd(w.endingBalance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* What is in each week: every item behind the In and Out numbers */}
      <div className="rounded-2xl border border-line bg-white p-5">
        <p className="mb-3 text-xs uppercase tracking-wider text-stone">What’s in each week</p>
        <div className="space-y-2">
          {f.weeks.map((w) => (
            <details key={w.index} className="rounded-xl border border-line px-3 py-2 text-sm" open={w.items.length > 0 && w.index === 1}>
              <summary className="flex cursor-pointer items-center justify-between gap-3 text-ink">
                <span>Week ending {fdate(w.weekEnd)}</span>
                <span className="tabular-nums text-stone">in {usd(w.inflow)} · out {usd(w.outflow)}</span>
              </summary>
              {w.items.length === 0 ? <p className="mt-2 text-stone">Nothing is due this week.</p> : (
                <ul className="mt-2 space-y-1.5">
                  {w.items.map((it, k) => (
                    <li key={k} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-ink">
                        {it.kind === 'ar' && it.ref
                          ? <Link href={`/crm/financials/invoice?n=${encodeURIComponent(it.ref)}`} className="text-tulip hover:underline">{it.label} · invoice {it.ref}</Link>
                          : it.label}
                        <span className="text-stone"> · {it.kind === 'ar' ? 'money in' : it.kind === 'adjust' ? (it.basis === 'in' ? 'adjustment in' : 'adjustment out') : it.kind === 'payroll' ? 'payroll' : 'bills'}{it.date ? ` · due ${fdate(it.date)}` : ''}</span>
                      </span>
                      <span className={'shrink-0 tabular-nums ' + (it.kind === 'ar' || (it.kind === 'adjust' && it.basis === 'in') ? 'text-[#3E9B4F]' : 'text-stone')}>{usd2(it.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      </div>

      {/* Drivers */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-5">
          <p className="mb-3 text-xs uppercase tracking-wider text-stone">Biggest money in (A/R)</p>
          {topAr.length === 0 ? <p className="text-sm text-stone">No open receivables in the window.</p> : (
            <ul className="space-y-1.5 text-sm">
              {topAr.map((i, k) => (
                <li key={k} className="flex items-center justify-between gap-3">
                  <span className="truncate text-ink">{i.label}</span>
                  <span className="shrink-0 tabular-nums text-stone">{usd(i.amount)}{i.date ? ` · ${fdate(i.date)}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-white p-5">
          <p className="mb-3 text-xs uppercase tracking-wider text-stone">Payroll paydays</p>
          {payrolls.length === 0 ? <p className="text-sm text-stone">No paydays in the window.</p> : (
            <ul className="space-y-1.5 text-sm">
              {payrolls.map((i, k) => (
                <li key={k} className="flex items-center justify-between gap-3">
                  <span className="truncate text-ink">{i.label}</span>
                  <span className="shrink-0 tabular-nums text-stone">{usd(i.amount)}{i.date ? ` · ${fdate(i.date)}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Manual layer — editable on the phone */}
      <div className="rounded-2xl border border-line bg-white p-5">
        <p className="text-xs uppercase tracking-wider text-stone">Adjustments</p>
        <p className="mt-1 text-sm text-stone">Add money in or out the books don’t know about yet — a loan payment, a deposit, a one-off.</p>

        {adjustments.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {adjustments.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                <span className="min-w-0 truncate text-ink">
                  {a.label || 'Adjustment'} <span className="text-stone">· {fdate(a.week_ending)}{a.source === 'sheet' ? ' · from sheet' : ''}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={'tabular-nums ' + (a.amount >= 0 ? 'text-[#3E9B4F]' : 'text-[#B91C1C]')}>{a.amount >= 0 ? '+' : '−'}{usd(Math.abs(a.amount))}</span>
                  <form action={deleteForecastAdjustment.bind(null, a.id)}>
                    <button className="text-xs text-stone hover:text-tulip-dark">Remove</button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        )}

        <form action={addForecastAdjustment} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto_auto_auto] sm:items-end">
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-stone">What</span>
            <input name="label" placeholder="e.g. Loan payment" className="w-full rounded-xl border border-line bg-ivory px-3 py-2.5 text-ink outline-none focus:border-tulip" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-stone">Week</span>
            <select name="week_ending" required className="w-full rounded-xl border border-line bg-ivory px-3 py-2.5 text-ink outline-none focus:border-tulip">
              {f.weeks.map((w) => <option key={w.weekEnd} value={w.weekEnd}>{fdate(w.weekEnd)}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-stone">Amount</span>
            <input name="amount" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="0" className="w-28 rounded-xl border border-line bg-ivory px-3 py-2.5 text-ink outline-none focus:border-tulip" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-stone">In/Out</span>
            <select name="direction" className="rounded-xl border border-line bg-ivory px-3 py-2.5 text-ink outline-none focus:border-tulip">
              <option value="out">Out</option>
              <option value="in">In</option>
            </select>
          </label>
          <button className="rounded-full bg-tulip px-4 py-2.5 text-sm text-ivory hover:bg-tulip-dark">Add</button>
        </form>
      </div>

      {/* The owner's Excel-style forecast, read from the Google Sheet */}
      <div className="rounded-2xl border border-line bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs uppercase tracking-wider text-stone">Your Excel forecast vs the platform</p>
          <span className="flex items-center gap-3">
            <a href={PLAN_SHEET_URL} target="_blank" rel="noreferrer" className="text-xs text-tulip hover:underline">Open the sheet</a>
            <ExcelPlanPush />
          </span>
        </div>
        {plan.ok ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-stone">
                  <th className="py-1 pr-3">Week ending</th>
                  <th className="py-1 pr-3 text-right">Sheet in</th><th className="py-1 pr-3 text-right">Platform in</th>
                  <th className="py-1 pr-3 text-right">Sheet out</th><th className="py-1 pr-3 text-right">Platform out</th>
                  <th className="py-1 pr-3 text-right">Sheet cash</th><th className="py-1 text-right">Platform cash</th>
                </tr>
              </thead>
              <tbody>
                {f.weeks.map((w) => {
                  const p = planByFriday.get(w.weekEnd);
                  return (
                    <tr key={w.weekEnd} className="border-t border-line tabular-nums">
                      <td className="py-1.5 pr-3">{fdate(w.weekEnd)}</td>
                      <td className="py-1.5 pr-3 text-right">{p ? usd(p.inflow) : '—'}</td><td className="py-1.5 pr-3 text-right">{usd(w.inflow)}</td>
                      <td className="py-1.5 pr-3 text-right">{p ? usd(p.outflow) : '—'}</td><td className="py-1.5 pr-3 text-right">{usd(w.outflow)}</td>
                      <td className="py-1.5 pr-3 text-right">{p && p.ending !== null ? usd(p.ending) : '—'}</td><td className="py-1.5 text-right">{usd(w.endingBalance)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-stone">Sheet weeks end Sunday and are matched to the platform’s Friday week. Platform money out includes your sheet’s non-payroll lines (owner draws, overhead, travel); payroll and invoices come from the books. The platform rolls forward from the real cash balance and open invoices, so cash will differ.</p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-stone">{plan.reason}</p>
        )}
      </div>

      {/* Google Sheets live sync */}
      <div className="rounded-2xl border border-line bg-white p-5">
        <p className="text-xs uppercase tracking-wider text-stone">Google Sheets</p>
        <p className="mt-1 mb-3 text-sm text-stone">Work the forecast in a live sheet — edit adjustments there and pull them back.</p>
        <CashSheetSync initialSheetUrl={settings?.google_sheet_url ?? null} syncedAt={settings?.sheet_synced_at ?? null} />
      </div>

      <p className="text-center text-xs text-stone">
        Payroll marked “accruing” grows as the crew clocks in and logs cars; “projected” uses the last period’s run rate. Ask Zordon “will I make payroll Friday?” for a read.
      </p>
    </div>
  );
}

function Kpi({ label, value, sub, bad, href }: { label: string; value: string; sub?: string; bad?: boolean; href?: string }) {
  const body = (
    <>
      <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
      <p className={'mt-1 font-display text-2xl tabular-nums ' + (bad ? 'text-[#B91C1C]' : 'text-ink')}>{value}</p>
      {sub && <p className="text-[11px] text-stone">{sub}</p>}
    </>
  );
  const box = 'block rounded-2xl border border-line bg-white p-4 text-center';
  return href ? <Link href={href} className={box + ' transition-colors hover:border-tulip/60'}>{body}</Link> : <div className={box}>{body}</div>;
}
