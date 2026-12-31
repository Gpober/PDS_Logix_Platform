import { createServerSupabase } from '@/lib/supabase/server';
import { getArAging, getCompanyFinancials, getFinancialsTrend, type TrendPeriod } from '@/lib/integrations/pdsbooks';
import { resolveMonthlyGoal, type ProductionSummary } from './data';

// Everything the home page shows, gathered in one pass. Each source is read on
// its own and allowed to fail quietly: a books outage should cost the page its
// finance tiles, not the whole page.

const TZ = 'America/Chicago'; // PDS runs on Dallas time
const pad = (n: number) => String(n).padStart(2, '0');

/** Today's calendar date in Dallas, as parts. */
export function dallasToday(now = new Date()): { y: number; m: number; d: number; iso: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const y = get('year'), m = get('month'), d = get('day');
  return { y, m, d, iso: `${y}-${pad(m)}-${pad(d)}`, hour: get('hour') % 24 };
}

const shiftDay = (iso: string, days: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
};

export interface HomeBeat {
  ran_at: string;
  notable: boolean;
  headline: string | null;
  one_thing: string | null;
  hand_off: string[];
  outcome: string;
}

export interface HomeData {
  today: string;
  monthLabel: string;
  counts: { clients: number; staff: number; activeStaff: number; leads: number; newLeads: number; jobs: number };
  production: {
    ok: boolean;
    month: ProductionSummary | null;
    monthUnits: number;
    lastMonthUnits: number;        // the full previous month
    lastMonthToDate: number;       // previous month through the same day, for a fair comparison
    goal: number;
    daily: { day: string; units: number }[]; // last 14 days, oldest first, gaps filled with 0
    todayUnits: number;
  };
  books: {
    status: 'ok' | 'not_configured' | 'error';
    asOf: string | null;
    ytd: { revenue: number; netIncome: number; grossMargin: number; netMargin: number } | null;
    cash: number | null;
    arTotal: number | null;
    arPastDue: number | null;
    apTotal: number | null;
    months: TrendPeriod[]; // this year, by month, only months with activity
    topAr: { customer: string; total: number; pastDue: number }[];
  };
  beat: HomeBeat | null;
}

async function settle<T>(p: PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

// The home page reads the stored copy of the unit log, never Connecteam live.
// A live read walks Connecteam's API and can take many seconds; four of them
// at once ran the page past its time limit. The copy is synced on a schedule
// and is what the monthly numbers are built on anyway.
async function storedSummary(from: string, to: string): Promise<ProductionSummary | null> {
  const sb = await createServerSupabase();
  const { data, error } = await sb.rpc('get_production_summary', { p_location: null, p_from: from, p_to: to });
  if (error || !data) return null;
  const d = data as Partial<ProductionSummary>;
  return {
    total_units: d.total_units ?? 0,
    date_from: d.date_from ?? null,
    date_to: d.date_to ?? null,
    locations: d.locations ?? [],
    by_service: d.by_service ?? [],
    by_staff: d.by_staff ?? [],
    by_month: d.by_month ?? [],
    by_day: d.by_day ?? [],
  };
}

/** Give a slow source a ceiling so one of them can never hold the page. */
function within<T>(p: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    settle(p, fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function getHomeData(): Promise<HomeData> {
  const t = dallasToday();
  const monthStart = `${t.y}-${pad(t.m)}-01`;
  const prevY = t.m === 1 ? t.y - 1 : t.y;
  const prevM = t.m === 1 ? 12 : t.m - 1;
  const prevStart = `${prevY}-${pad(prevM)}-01`;
  const prevDays = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
  const prevEnd = `${prevY}-${pad(prevM)}-${pad(prevDays)}`;
  const prevSameDay = `${prevY}-${pad(prevM)}-${pad(Math.min(t.d, prevDays))}`;
  const twoWeeksAgo = shiftDay(t.iso, -13);

  const sb = await createServerSupabase();
  const head = (table: string) => sb.from(table).select('*', { count: 'exact', head: true });

  const [
    clients, staff, activeStaff, leads, newLeads, jobs,
    month, lastMonth, lastToDate, recent, goal,
    ytdRes, trendRes, agingRes, beatRes,
  ] = await Promise.all([
    settle(head('clients').then((r) => r.count ?? 0), 0),
    settle(head('staff').then((r) => r.count ?? 0), 0),
    settle(head('staff').eq('is_active', true).then((r) => r.count ?? 0), 0),
    settle(head('leads').then((r) => r.count ?? 0), 0),
    settle(head('leads').gte('created_at', `${shiftDay(t.iso, -7)}T00:00:00Z`).then((r) => r.count ?? 0), 0),
    settle(head('jobs').then((r) => r.count ?? 0), 0),
    within<ProductionSummary | null>(storedSummary(monthStart, t.iso), 8000, null),
    within<ProductionSummary | null>(storedSummary(prevStart, prevEnd), 8000, null),
    within<ProductionSummary | null>(storedSummary(prevStart, prevSameDay), 8000, null),
    within<ProductionSummary | null>(storedSummary(twoWeeksAgo, t.iso), 8000, null),
    settle(resolveMonthlyGoal(null, `${t.y}-${pad(t.m)}`), 0),
    within(getCompanyFinancials({ from: `${t.y}-01-01`, to: t.iso }), 9000, { status: 'error' as const, message: 'unavailable' }),
    within(getFinancialsTrend({ from: `${t.y}-01-01`, to: t.iso }, 'month'), 9000, { status: 'error' as const, message: 'unavailable' }),
    within(getArAging(), 9000, { status: 'error' as const, message: 'unavailable' }),
    settle(
      sb.from('heartbeats').select('ran_at, notable, headline, one_thing, hand_off, outcome')
        .order('ran_at', { ascending: false }).limit(1).maybeSingle().then((r) => r.data),
      null,
    ),
  ]);

  // Last 14 days, every day present so the bars line up with the calendar.
  const byDay = new Map((recent?.by_day ?? []).map((r) => [String(r.day).slice(0, 10), Number(r.units) || 0]));
  const daily = Array.from({ length: 14 }, (_, i) => {
    const day = shiftDay(twoWeeksAgo, i);
    return { day, units: byDay.get(day) ?? 0 };
  });

  const c = ytdRes.status === 'ok' ? ytdRes.data : null;
  const months = trendRes.status === 'ok'
    ? trendRes.data.periods.filter((p) => p.revenue !== 0 || p.netIncome !== 0)
    : [];
  const topAr = agingRes.status === 'ok'
    ? agingRes.data.rows.slice(0, 4).map((r) => ({
        customer: r.customer, total: r.total, pastDue: Math.round((r.d1_30 + r.d31_60 + r.d61_90 + r.d90_plus) * 100) / 100,
      }))
    : [];

  const b = beatRes as (Omit<HomeBeat, 'hand_off'> & { hand_off: string[] | null }) | null;

  return {
    today: t.iso,
    monthLabel: new Date(`${monthStart}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }),
    counts: { clients, staff, activeStaff, leads, newLeads, jobs },
    production: {
      ok: month !== null,
      month,
      monthUnits: month?.total_units ?? 0,
      lastMonthUnits: lastMonth?.total_units ?? 0,
      lastMonthToDate: lastToDate?.total_units ?? 0,
      goal,
      daily,
      todayUnits: byDay.get(t.iso) ?? 0,
    },
    books: {
      status: ytdRes.status === 'ok' ? 'ok' : ytdRes.status === 'not_configured' ? 'not_configured' : 'error',
      asOf: c?.asOf ?? null,
      ytd: c ? { revenue: c.revenue, netIncome: c.netIncome, grossMargin: c.grossMargin, netMargin: c.netMargin } : null,
      cash: c?.cashBalance ?? null,
      arTotal: c?.receivables.total ?? null,
      arPastDue: c?.receivables.pastDue ?? null,
      apTotal: c?.payables.total ?? null,
      months,
      topAr,
    },
    beat: b ? { ...b, hand_off: b.hand_off ?? [] } : null,
  };
}
