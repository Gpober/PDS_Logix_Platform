import { google } from 'googleapis';
import { getAuthedClient } from '@/lib/integrations/google';

// The owner's Excel-style cash forecast (a Google Sheet) read next to the
// platform's own forecast. The sheet is read-only here: its own tabs are never
// written. The platform's forecast is copied into a separate "Platform Forecast"
// tab in the same file (see /api/cashflow-sheet/push-plan).

export const PLAN_SHEET_ID = process.env.PDS_PLAN_SHEET_ID || '1GUY6Nnf5b7lCMWZhZulTzE_q2uXHiG7-6RZVPNnsv4Y';
export const PLAN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${PLAN_SHEET_ID}/edit`;
export const PLAN_TAB = 'Weekly Cashflow';
export const PLATFORM_TAB = 'Platform Forecast';

export interface PlanOut { label: string; amount: number }
export interface PlanWeek { sunday: string; inflow: number; outflow: number; payroll: number; net: number; ending: number | null; /** Outflow lines other than payroll (owner draws, overhead, travel...). */ outs: PlanOut[] }

/** "$36,757", "($7,080)", "-12", 5 -> number; blank or text -> null. */
export function parseMoney(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  const n = Number(t.replace(/[()$,\s-]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** "1/4/2026" -> "2026-01-04". */
export function parseSheetDate(v: unknown): string | null {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) : null;
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

/** Turn the Weekly Cashflow grid into one row per week. */
export function parsePlan(values: unknown[][]): PlanWeek[] {
  const header = values.findIndex((r) => String(r?.[1] ?? '').trim() === 'Account');
  if (header < 0) return [];
  const cols: { col: number; sunday: string }[] = [];
  (values[header] ?? []).forEach((c, i) => { const d = i >= 3 ? parseSheetDate(c) : null; if (d) cols.push({ col: i, sunday: d }); });
  const rowOf = (test: (label: string) => boolean) => values.slice(header + 1).filter((r) => test(String(r?.[1] ?? '').trim()));
  const inflow = rowOf((l) => l === 'Total Inflows')[0];
  const outflow = rowOf((l) => l === 'Total Outflows')[0];
  const net = rowOf((l) => l === 'Net Cash Flow')[0];
  const ending = rowOf((l) => l === 'Ending Cash Balance')[0];
  const payroll = rowOf((l) => /^Contractors & Payroll: Payroll [AB]/.test(l));
  const at = (r: unknown[] | undefined, c: number) => parseMoney(r?.[c]) ?? 0;
  // Individual expense lines: rows whose Section column says Outflow, except payroll.
  const outRows = values.slice(header + 1).filter((r) => /^Outflow/.test(String(r?.[2] ?? '').trim()) && !/^Contractors & Payroll: Payroll [AB]/.test(String(r?.[1] ?? '').trim()));
  return cols.map(({ col, sunday }) => ({
    sunday,
    inflow: at(inflow, col),
    outflow: at(outflow, col),
    payroll: payroll.reduce((t, r) => t + at(r, col), 0),
    net: at(net, col),
    ending: parseMoney(ending?.[col]),
    outs: outRows
      .map((r) => ({ label: String(r?.[1] ?? '').trim(), amount: at(r, col) }))
      .filter((o) => o.label && Math.abs(o.amount) >= 0.005),
  }));
}

export type PlanResult = { ok: true; weeks: PlanWeek[] } | { ok: false; reason: string };

export async function fetchPlan(): Promise<PlanResult> {
  try {
    const auth = await getAuthedClient();
    if (!auth) return { ok: false, reason: 'Google isn’t connected on the platform yet (Settings → Google → Connect).' };
    const sheets = google.sheets({ version: 'v4', auth });
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: PLAN_SHEET_ID, range: `'${PLAN_TAB}'!A1:DD60`, valueRenderOption: 'FORMATTED_VALUE' });
    const weeks = parsePlan((res.data.values ?? []) as unknown[][]);
    return weeks.length ? { ok: true, weeks } : { ok: false, reason: 'The sheet was found but its weekly rows weren’t recognised.' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    const denied = /403|404|not found|permission|insufficient/i.test(msg);
    return { ok: false, reason: denied ? 'The connected Google account can’t open the forecast sheet. Share it with that account, or reconnect Google with the right one.' : 'Couldn’t read the forecast sheet right now.' };
  }
}

const MS_DAY = 86_400_000;
/** The Friday two days before a sheet week's Sunday — the platform's week-ending day. */
export function fridayOf(sunday: string): string {
  return new Date(Date.parse(`${sunday}T00:00:00Z`) - 2 * MS_DAY).toISOString().slice(0, 10);
}

/**
 * Add the sheet's non-payroll outflows (owner draws, overhead, travel...) to the
 * platform forecast so its "money out" matches the owner's plan. Payroll and
 * invoices still come from the platform/books, so nothing is counted twice.
 */
export function withSheetOuts<T extends { weeks: { weekEnd: string; outflow: number; net: number; endingBalance: number; items: { label: string; amount: number; date: string | null; kind: string; basis?: string }[] }[]; anchor: { balance: number }; lowPoint: { weekEnd: string; balance: number }; totalOut: number }>(f: T, plan: PlanWeek[]): T {
  const byFri = new Map(plan.map((w) => [fridayOf(w.sunday), w]));
  let bal = f.anchor.balance;
  let added = 0;
  const weeks = f.weeks.map((w) => {
    const p = byFri.get(w.weekEnd);
    const extra = (p?.outs ?? []).reduce((t, o) => t + o.amount, 0);
    const items = [...w.items, ...(p?.outs ?? []).map((o) => ({ label: o.label, amount: o.amount, date: w.weekEnd, kind: 'adjust', basis: 'from your sheet' }))];
    const outflow = w.outflow + extra;
    const net = w.net - extra;
    bal = Math.round((bal + net) * 100) / 100;
    added += extra;
    return { ...w, items, outflow, net, endingBalance: bal };
  });
  const low = weeks.reduce((m, w) => (w.endingBalance < m.balance ? { weekEnd: w.weekEnd, balance: w.endingBalance } : m), { weekEnd: weeks[0]?.weekEnd ?? f.lowPoint.weekEnd, balance: weeks[0]?.endingBalance ?? f.lowPoint.balance });
  return { ...f, weeks, lowPoint: low, totalOut: f.totalOut + added };
}
