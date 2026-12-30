// Bi-weekly pay periods, PDS-style: each period runs Thursday → Wednesday (14
// days). Two staggered groups A and B run a week apart; each worker is on one
// group (staff.payroll_group). Before late Oct 2026 each group was paid its own
// Friday (period end + 9 days), so payroll went out every Friday, alternating.
// Since then both groups are paid together in one run every two weeks — see
// PAY_RUN_OVERRIDES below.
//
// All math is UTC calendar-day math on YYYY-MM-DD strings so it never drifts
// with server timezone. Override the group-A anchor with PAY_PERIOD_ANCHOR
// (must be a Thursday that starts a real group-A period).

export type PayGroup = 'A' | 'B';

// A Thursday that begins a group-A period. Aligned to PDS's live schedule
// (payday Fri 2025-01-03 → period Thu 2024-12-12 … Wed 2024-12-25).
export const PAY_PERIOD_ANCHOR = process.env.PAY_PERIOD_ANCHOR || '2024-12-12';
export const PAY_PERIOD_DAYS = 14;
export const GROUP_B_OFFSET_DAYS = 7; // group B is one week after group A
export const PAY_DATE_LAG_DAYS = 9;   // OLD schedule: payday = period end + 9 days (a Friday)

// NEW schedule (from the 2026-10-29 group-A period on): groups A and B are paid
// together in ONE run, semi-monthly on the 2nd and 17th (a day after Manheim and
// Dent Wizard pay PDS on the 1st and 16th). A weekend date moves to the next
// weekday. A run pays group A's latest closed period and group B's period from
// the week before. A run's pay date is the first 2nd/17th at least
// PAY_RUN_MIN_LAG_DAYS after group A's period ends. PAY_RUN_OVERRIDES covers
// holidays and one-offs. Keys are the Thursday the group-A period starts.
export const PAY_RUN_CUTOVER_A_START = '2026-10-29';
export const PAY_RUN_MIN_LAG_DAYS = 6;
export const PAY_RUN_OVERRIDES: Record<string, string> = {
  '2026-12-10': '2027-01-05', // A Dec 10–23 · B Dec 3–16 (Jan 2 is a Saturday after the holiday)
};

const MS_DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function fromUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function addDays(iso: string, n: number): string {
  return fromUtc(toUtc(iso) + n * MS_DAY);
}

const anchorFor = (group: PayGroup) => (group === 'B' ? addDays(PAY_PERIOD_ANCHOR, GROUP_B_OFFSET_DAYS) : PAY_PERIOD_ANCHOR);

export interface PayPeriod {
  group: PayGroup;
  index: number;   // periods since this group's anchor (0 = the anchor period)
  start: string;   // inclusive YYYY-MM-DD (a Thursday)
  end: string;     // inclusive YYYY-MM-DD (a Wednesday, start + 13 days)
  payDate: string; // the Friday this period is paid (end + 9 days)
}

// US bank holidays (Federal Reserve calendar): a pay date never lands on one.
function nthWeekday(y: number, m: number, dow: number, n: number): number {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  return Date.UTC(y, m, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
}
function lastMonday(y: number, m: number): number {
  const last = new Date(Date.UTC(y, m + 1, 0));
  return Date.UTC(y, m, last.getUTCDate() - ((last.getUTCDay() + 6) % 7));
}
function bankHolidays(y: number): Set<string> {
  const fixed = [[0, 1], [5, 19], [6, 4], [10, 11], [11, 25]].map(([m, d]) => {
    const t = Date.UTC(y, m, d);
    return new Date(t).getUTCDay() === 0 ? t + MS_DAY : t; // Sunday -> Monday; Saturday is not moved
  });
  return new Set([
    ...fixed,
    nthWeekday(y, 0, 1, 3), nthWeekday(y, 1, 1, 3), lastMonday(y, 4),
    nthWeekday(y, 8, 1, 1), nthWeekday(y, 9, 1, 2), nthWeekday(y, 10, 4, 4),
  ].map(fromUtc));
}

// First 2nd/17th on or after the given day, moved to the next business day when
// it falls on a weekend or bank holiday.
function semiMonthlyPayDate(onOrAfter: string): string {
  const [y, m, d] = onOrAfter.split('-').map(Number);
  let t = d <= 2 ? Date.UTC(y, m - 1, 2) : d <= 17 ? Date.UTC(y, m - 1, 17) : Date.UTC(y, m, 2);
  for (;;) {
    const dow = new Date(t).getUTCDay();
    const iso = fromUtc(t);
    if (dow !== 0 && dow !== 6 && !bankHolidays(Number(iso.slice(0, 4))).has(iso)) return iso;
    t += MS_DAY;
  }
}

function build(group: PayGroup, index: number): PayPeriod {
  const start = addDays(anchorFor(group), index * PAY_PERIOD_DAYS);
  const end = addDays(start, PAY_PERIOD_DAYS - 1);
  // The run this period belongs to is named by its group-A period start (group B
  // runs a week behind, so its run is the A period that starts a week later).
  const runAStart = group === 'B' ? addDays(start, GROUP_B_OFFSET_DAYS) : start;
  if (runAStart >= PAY_RUN_CUTOVER_A_START) {
    const aEnd = addDays(runAStart, PAY_PERIOD_DAYS - 1);
    return { group, index, start, end, payDate: PAY_RUN_OVERRIDES[runAStart] ?? semiMonthlyPayDate(addDays(aEnd, PAY_RUN_MIN_LAG_DAYS)) };
  }
  return { group, index, start, end, payDate: addDays(end, PAY_DATE_LAG_DAYS) };
}

// The pay period (for a group) that contains a given day.
export function payPeriodContaining(dayIso: string, group: PayGroup = 'A'): PayPeriod {
  const days = Math.floor((toUtc(dayIso) - toUtc(anchorFor(group))) / MS_DAY);
  return build(group, Math.floor(days / PAY_PERIOD_DAYS));
}

export function payPeriodByIndex(index: number, group: PayGroup = 'A'): PayPeriod {
  return build(group, index);
}

export function shiftPayPeriod(period: PayPeriod, delta: number): PayPeriod {
  return build(period.group, period.index + delta);
}

const fmt = (iso: string, withYear: boolean) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

// e.g. "Jul 24 – Aug 6, 2026"
export function payPeriodLabel(period: PayPeriod): string {
  const sameYear = period.start.slice(0, 4) === period.end.slice(0, 4);
  return `${fmt(period.start, !sameYear)} – ${fmt(period.end, true)}`;
}

// e.g. "Fri Aug 15, 2026"
export function payDateLabel(period: PayPeriod): string {
  return new Date(`${period.payDate}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const asGroup = (v: unknown): PayGroup => (v === 'B' ? 'B' : 'A');


// Fixed pay that is paid once a month, on the month's first pay date, instead of
// on every check. Named as the person appears on the Team page.
export const FIRST_PAYROLL_OF_MONTH_ONLY: readonly string[] = ['Greg Pober']; // the I AM CFO fee

/** True when this period's pay date is the first pay date of its calendar month. */
export function isFirstPayDateOfMonth(period: PayPeriod): boolean {
  return shiftPayPeriod(period, -1).payDate.slice(0, 7) !== period.payDate.slice(0, 7);
}

/** The fixed amount a person gets on this period's check: zero when theirs is monthly and this is not the month's first pay date. */
export function fixedPayThisCheck(name: string | null, perCheck: number | null, period: PayPeriod): number {
  const amount = perCheck ?? 0;
  if (!amount || !name || !FIRST_PAYROLL_OF_MONTH_ONLY.includes(name)) return amount;
  return isFirstPayDateOfMonth(period) ? amount : 0;
}
