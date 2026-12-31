// PDS Logix books — read the real financial ledger (server-only).
//
// PDS's QuickBooks data is synced into the "PDS Logix" I AM CFO data warehouse
// (a Supabase project) as a flat `journal_entry_lines` table — the exact same
// mirror the pdslogix.net dashboards read from. This module reads it directly so
// Zordon can pull the SAME numbers the dashboards show, plus per-customer
// breakdowns the dashboards compute, and turn them into varied reports.
//
// We replicate QBO's own report math so our totals match QuickBooks:
//   1. Non-posting transactions (Estimates, Sales/Purchase Orders, Pending
//      invoices) are excluded — entry-aware, so both halves of a split entry
//      drop together (see filterPosting below, ported from the tenant app's
//      qboFilters.ts).
//   2. The P&L is sectioned Income / COGS / Expense / Other Income / Other
//      Expense exactly as QBO subtotals it.
//
// Reads only. Writes (posting invoices/bills) still go through the I AM CFO
// partner API against the live QBO connection — see lib/integrations/iamcfo.ts.
//
// Config (server-only):
//   PDS_BOOKS_SUPABASE_URL   the data-warehouse URL (…​.supabase.co)
//   PDS_BOOKS_SUPABASE_KEY   a key that can read the finance tables
//   PDS_BOOKS_ORG_ID         optional; scope to one org (defaults to all rows,
//                            since this warehouse holds a single company)

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cache } from 'react';
import { arBucket } from '@/lib/crm/arBucket';

const URL = process.env.PDS_BOOKS_SUPABASE_URL;
const KEY = process.env.PDS_BOOKS_SUPABASE_KEY;
const ORG_ID = process.env.PDS_BOOKS_ORG_ID; // optional single-org scope
// The PDS Logix org id in the warehouse. Needed for the cash-flow RPC, which is
// org-scoped; defaults to PDS Logix but can be overridden by PDS_BOOKS_ORG_ID.
const RPC_ORG = ORG_ID ?? 'ba5ac7ab-ff03-42c8-9e63-3a5a444449ca';

// Cash anchor for the cash-flow statement's absolute balance. A couple of old
// bank accounts in the ledger are missing their pre-2020 opening balances, so a
// raw all-time bank sum is off by a constant — the same reason the pdslogix.net
// balance sheet uses a manual "beginning balance". Period cash MOVEMENT is exact,
// so we anchor to one known-correct cash figure (QuickBooks' cash at this date)
// and roll it forward with the exact ledger movement. Override via env if the
// books are ever restated. Default: PDS's QBO cash at 2026-01-01.
const CASH_ANCHOR_DATE = process.env.PDS_BOOKS_CASH_ANCHOR_DATE ?? '2026-01-01';
const CASH_ANCHOR_AMOUNT = process.env.PDS_BOOKS_CASH_ANCHOR_AMOUNT != null
  ? Number(process.env.PDS_BOOKS_CASH_ANCHOR_AMOUNT)
  : 92885.90;

export function booksConfigured(): boolean {
  return Boolean(URL && KEY);
}

let _client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!_client) {
    _client = createClient(URL!, KEY!, { auth: { persistSession: false } });
  }
  return _client;
}

export type BooksResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_configured' }
  | { status: 'error'; message: string };

// ---- QBO-faithful helpers (ported from the tenant app's qboFilters.ts) ------

const NON_POSTING = new Set(['estimate', 'sales order', 'purchase order', 'pending invoice', 'pending sale']);

interface RawLine {
  entry_number: string | null;
  customer: string | null;
  account?: string | null;
  account_type: string | null;
  debit: number | null;
  credit: number | null;
  posting: string | null;
  type: string | null;
  date?: string | null;
}

const isPosting = (r: { posting?: string | null; type?: string | null }): boolean => {
  if (r.posting === 'No') return false;
  const t = (r.type ?? '').toString().toLowerCase().trim();
  if (t && NON_POSTING.has(t)) return false;
  return true;
};

// Drop every line sharing an entry_number with any non-posting line, so a split
// entry (e.g. an Estimate whose income leg is a legacy untagged row) nets to zero
// instead of inflating revenue — matching QBO's P&L exactly.
function filterPosting<T extends RawLine>(rows: T[]): T[] {
  const bad = new Set<string>();
  for (const r of rows) {
    if (r.entry_number && !isPosting(r)) bad.add(r.entry_number);
  }
  return rows.filter((r) => isPosting(r) && !(r.entry_number && bad.has(r.entry_number)));
}

type Bucket = 'INCOME' | 'OTHER_INCOME' | 'COGS' | 'EXPENSE' | 'OTHER_EXPENSE' | null;
function bucket(accountType: string | null): Bucket {
  const t = (accountType ?? '').toLowerCase();
  if (t === 'other income') return 'OTHER_INCOME';
  if (t === 'other expense') return 'OTHER_EXPENSE';
  if (t === 'cost of goods sold' || t === 'cogs') return 'COGS';
  if (t === 'income' || t.includes('income') || t.includes('revenue')) return 'INCOME';
  if (t === 'expenses' || t.includes('expense')) return 'EXPENSE';
  return null;
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---- period handling --------------------------------------------------------

function monthRange(d: Date): { from: string; to: string } {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const mm = String(m + 1).padStart(2, '0');
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

function periodLabel(from: string, to: string): string {
  const s = new Date(`${from}T00:00:00Z`);
  const e = new Date(`${to}T00:00:00Z`);
  const monthYear = (x: Date) => x.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const fullDate = (x: Date) => x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const sameMonth = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth();
  const lastOfMonth = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate();
  const isFullMonth = sameMonth && s.getUTCDate() === 1 && e.getUTCDate() === lastOfMonth;
  // A full calendar month reads as "July 2026"; a partial month or any other
  // span reads as exact dates ("Jul 1–28, 2026", "Jan 1, 2026 – Jun 30, 2026")
  // so a period is never mistaken for one the owner ran in QuickBooks.
  if (isFullMonth) return monthYear(s);
  if (sameMonth) {
    const mo = s.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    return `${mo} ${s.getUTCDate()}–${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  return `${fullDate(s)} – ${fullDate(e)}`;
}

function dayBefore(d: string): string {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

// Page through a filtered select (Supabase caps a response at 1000 rows).
async function fetchAll(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<RawLine[]> {
  // Pages are fetched several at a time instead of one after another: a year of
  // ledger lines is dozens of pages, and a serial walk made every tab slow.
  const page = 1000;
  const batch = 8;
  const out: RawLine[] = [];
  for (let start = 0; ; start += batch * page) {
    const results = await Promise.all(
      Array.from({ length: batch }, (_, k) => build(start + k * page, start + k * page + page - 1)),
    );
    let done = false;
    for (const { data, error } of results) {
      if (error) throw new Error((error as { message?: string })?.message ?? 'query failed');
      const rows = (data ?? []) as RawLine[];
      out.push(...rows);
      if (rows.length < page) { done = true; break; }
    }
    if (done) break;
  }
  return out;
}

// Optionally pin a query to one org. Typed loosely on purpose: the PostgREST
// builder's generic types are too deep to thread through here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function scoped(q: any): any {
  return ORG_ID ? q.eq('organization_id', ORG_ID) : q;
}

// Pull the P&L-relevant lines (income + expense sections) for a window.
// Memoized per request, so the overview's several readers share one download.
const fetchPLLines = cache(async function fetchPLLines(from: string, to: string): Promise<RawLine[]> {
  // Summary first: the database returns the income and expense lines already
  // summed per customer, account and day (about a ninth of the rows, posting
  // rule applied). The raw download below is the fallback if that is unavailable.
  try {
    return await fetchAll((lo, hi) =>
      db().rpc('ledger_pnl_rows_v1', { p_from: from, p_to: to, p_org_id: ORG_ID ?? null }).range(lo, hi),
    );
  } catch {
    // fall through to the line-by-line read
  }
  return fetchAll((lo, hi) =>
    scoped(
      db()
        .from('journal_entry_lines')
        .select('entry_number,customer,account,account_type,debit,credit,posting,type,date'),
    )
      .gte('date', from)
      .lte('date', to)
      .range(lo, hi),
  );
});

// The latest month that actually has ledger activity — so an empty current month
// never reports a misleading all-zero P&L.
async function latestMonth(): Promise<{ from: string; to: string } | null> {
  const { data } = await scoped(db().from('journal_entry_lines').select('date'))
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  const d = (data as { date?: string } | null)?.date;
  return d ? monthRange(new Date(`${d}T00:00:00Z`)) : null;
}

// ---- shapes -----------------------------------------------------------------

export interface PnL {
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  otherIncome: number;
  otherExpense: number;
  netIncome: number;
  grossMargin: number; // %
  netMargin: number; // %
}

export interface CompanyFinancials extends PnL {
  period: string;
  from: string;
  to: string;
  cashBalance: number;
  receivables: { total: number; pastDue: number };
  payables: { total: number };
  asOf: string; // latest ledger date in the warehouse
}

export interface CustomerPnL extends PnL {
  customer: string;
}

// Sum a set of lines into a P&L, using QBO's credit/debit conventions per section.
function foldPnL(lines: RawLine[]): PnL {
  let revenue = 0, cogs = 0, opex = 0, otherIncome = 0, otherExpense = 0;
  for (const l of lines) {
    const d = num(l.debit), c = num(l.credit);
    switch (bucket(l.account_type)) {
      case 'INCOME': revenue += c - d; break;
      case 'OTHER_INCOME': otherIncome += c - d; break;
      case 'COGS': cogs += d - c; break;
      case 'EXPENSE': opex += d - c; break;
      case 'OTHER_EXPENSE': otherExpense += d - c; break;
      default: break;
    }
  }
  const grossProfit = revenue - cogs;
  const netIncome = grossProfit - opex + otherIncome - otherExpense;
  return {
    revenue: round2(revenue),
    cogs: round2(cogs),
    grossProfit: round2(grossProfit),
    operatingExpenses: round2(opex),
    otherIncome: round2(otherIncome),
    otherExpense: round2(otherExpense),
    netIncome: round2(netIncome),
    grossMargin: revenue > 0 ? round2((grossProfit / revenue) * 100) : 0,
    netMargin: revenue > 0 ? round2((netIncome / revenue) * 100) : 0,
  };
}

// ---- public reads -----------------------------------------------------------

// All-time cash balance. One database call; the old way downloaded every bank
// line since 2018 (about 48,000 rows, 48 requests) on every overview, forecast
// and cash page. Falls back to that sum if the function is unavailable.
const getLedgerCash = cache(async function getLedgerCash(): Promise<number> {
  const { data, error } = await db().rpc('ledger_cash_balance_v1', { p_org_id: ORG_ID ?? null });
  if (!error && data !== null && data !== undefined) return round2(num(data));
  const cashLines = await fetchAll((lo, hi) =>
    scoped(db().from('journal_entry_lines').select('debit,credit,account_type,posting,type'))
      .or('account_type.ilike.%bank%,account_type.ilike.%cash%')
      .range(lo, hi),
  );
  return round2(filterPosting(cashLines as RawLine[]).reduce((t, l) => t + num(l.debit) - num(l.credit), 0));
});

// Company-level P&L for a period + point-in-time cash / A/R / A/P. Mirrors the
// pdslogix.net overview. Defaults to the current month, falling back to the most
// recent month with activity.
export async function getCompanyFinancials(range?: { from?: string; to?: string }): Promise<BooksResult<CompanyFinancials>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    let from = range?.from, to = range?.to;
    if (!from || !to) {
      const r = monthRange(new Date());
      from = from ?? r.from;
      to = to ?? r.to;
    }
    let lines = filterPosting(await fetchPLLines(from, to));
    if (lines.length === 0 && !range?.from && !range?.to) {
      const lm = await latestMonth();
      if (lm) { from = lm.from; to = lm.to; lines = filterPosting(await fetchPLLines(from, to)); }
    }
    const pnl = foldPnL(lines);

    // Cash on hand: net of all cash/bank accounts, all-time (a balance, not a flow).
    const cashBalance = await getLedgerCash();

    const { receivables, payables, asOf } = await cashPosition();

    return {
      status: 'ok',
      data: {
        period: periodLabel(from!, to!),
        from: from!, to: to!,
        ...pnl,
        cashBalance,
        receivables,
        payables,
        asOf,
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the books.' };
  }
}

// Per-customer P&L for a period — the breakdown the dashboards show, ranked by
// revenue. Zero-activity customers are dropped. "Not specified" collects lines
// with no customer (overhead/company-wide) — the same label QuickBooks uses.
export async function getCustomerFinancials(range?: { from?: string; to?: string }): Promise<
  BooksResult<{ period: string; from: string; to: string; customers: CustomerPnL[] }>
> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    let from = range?.from, to = range?.to;
    if (!from || !to) {
      const r = monthRange(new Date());
      from = from ?? r.from;
      to = to ?? r.to;
    }
    let lines = filterPosting(await fetchPLLines(from, to));
    if (lines.length === 0 && !range?.from && !range?.to) {
      const lm = await latestMonth();
      if (lm) { from = lm.from; to = lm.to; lines = filterPosting(await fetchPLLines(from, to)); }
    }

    const byCustomer = new Map<string, RawLine[]>();
    for (const l of lines) {
      const key = l.customer && l.customer.trim() ? l.customer.trim() : 'Not specified';
      const arr = byCustomer.get(key) ?? [];
      arr.push(l);
      byCustomer.set(key, arr);
    }
    const customers: CustomerPnL[] = [];
    for (const [customer, rows] of byCustomer) {
      const pnl = foldPnL(rows);
      if (pnl.revenue === 0 && pnl.operatingExpenses === 0 && pnl.cogs === 0 && pnl.netIncome === 0) continue;
      customers.push({ customer, ...pnl });
    }
    customers.sort((a, b) => b.revenue - a.revenue);
    return { status: 'ok', data: { period: periodLabel(from!, to!), from: from!, to: to!, customers } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the books.' };
  }
}

export interface AccountAmount { account: string; amount: number }
export interface AccountBreakdown {
  period: string;
  from: string;
  to: string;
  customer: string | null; // set when scoped to one client
  income: AccountAmount[];
  costOfGoodsSold: AccountAmount[];
  expenses: AccountAmount[];
  otherIncome: AccountAmount[];
  otherExpense: AccountAmount[];
  subtotals: PnL;
}

// Itemized P&L by ACCOUNT — every GL line (Condition Reports, Detail Services,
// Photography, Contractors & Payroll, Travel:Hotel …) with its net for the
// period, grouped Income / COGS / Expense / Other, exactly like QuickBooks' P&L
// detail. Sub-accounts read as "Parent:Sub". Optionally scoped to one customer
// (matches the QBO customer name, sub-customers included).
export async function getAccountBreakdown(range?: { from?: string; to?: string }, customer?: string): Promise<BooksResult<AccountBreakdown>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    let from = range?.from, to = range?.to;
    if (!from || !to) {
      const r = monthRange(new Date());
      from = from ?? r.from;
      to = to ?? r.to;
    }
    let lines = filterPosting(await fetchPLLines(from, to));
    if (lines.length === 0 && !range?.from && !range?.to) {
      const lm = await latestMonth();
      if (lm) { from = lm.from; to = lm.to; lines = filterPosting(await fetchPLLines(from, to)); }
    }
    const needle = customer?.trim().toLowerCase();
    if (needle) lines = lines.filter((l) => (l.customer ?? '').toLowerCase().includes(needle));

    const maps: Record<Exclude<Bucket, null>, Map<string, number>> = {
      INCOME: new Map(), COGS: new Map(), EXPENSE: new Map(), OTHER_INCOME: new Map(), OTHER_EXPENSE: new Map(),
    };
    for (const l of lines) {
      const b = bucket(l.account_type);
      if (!b) continue;
      const account = (l.account && l.account.trim()) || l.account_type || 'Uncategorized';
      const d = num(l.debit), c = num(l.credit);
      const amt = b === 'INCOME' || b === 'OTHER_INCOME' ? c - d : d - c;
      maps[b].set(account, (maps[b].get(account) ?? 0) + amt);
    }
    const toList = (m: Map<string, number>): AccountAmount[] =>
      [...m.entries()].map(([account, amount]) => ({ account, amount: round2(amount) }))
        .filter((a) => a.amount !== 0)
        .sort((a, b) => b.amount - a.amount);

    // Subtotals fold from the same lines so they always reconcile to the detail.
    const subtotals = foldPnL(lines);
    return {
      status: 'ok',
      data: {
        period: periodLabel(from!, to!),
        from: from!, to: to!,
        customer: customer?.trim() || null,
        income: toList(maps.INCOME),
        costOfGoodsSold: toList(maps.COGS),
        expenses: toList(maps.EXPENSE),
        otherIncome: toList(maps.OTHER_INCOME),
        otherExpense: toList(maps.OTHER_EXPENSE),
        subtotals,
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the books.' };
  }
}

export type Granularity = 'month' | 'quarter' | 'year';

// Which period a date falls in, plus a human label and the period's bounds.
function periodBucket(dateStr: string, g: Granularity): { key: string; label: string; from: string; to: string } {
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7)); // 1-12
  const monthName = (mm: number) => new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const lastDay = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (g === 'year') return { key: `${y}`, label: `${y}`, from: `${y}-01-01`, to: `${y}-12-31` };
  if (g === 'quarter') {
    const q = Math.floor((m - 1) / 3) + 1;
    const startM = (q - 1) * 3 + 1;
    const endM = startM + 2;
    return {
      key: `${y}-Q${q}`, label: `Q${q} ${y}`,
      from: `${y}-${String(startM).padStart(2, '0')}-01`,
      to: `${y}-${String(endM).padStart(2, '0')}-${String(lastDay(y, endM)).padStart(2, '0')}`,
    };
  }
  const mm = String(m).padStart(2, '0');
  return { key: `${y}-${mm}`, label: `${monthName(m)} ${y}`, from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay(y, m)).padStart(2, '0')}` };
}

export interface TrendPeriod extends PnL { period: string; from: string; to: string }
export interface CustomerTrendCell { customer: string; revenue: number; netIncome: number }
export interface FinancialsTrend {
  granularity: Granularity;
  from: string;
  to: string;
  customer: string | null;
  periods: TrendPeriod[];
  byCustomer: { period: string; customers: CustomerTrendCell[] }[] | null;
}

// A P&L TIME SERIES — the same books, sliced by period (month / quarter / year)
// across a range, so a report can trend over time. Optionally filter to one
// customer, or set groupByCustomer to also get each period split by customer
// (revenue + net). Every period folds from posting lines, so it reconciles to
// the single-period tools. Defaults to the current calendar year.
export async function getFinancialsTrend(
  range?: { from?: string; to?: string },
  granularity: Granularity = 'month',
  opts?: { customer?: string; groupByCustomer?: boolean },
): Promise<BooksResult<FinancialsTrend>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    let from = range?.from, to = range?.to;
    if (!from || !to) {
      const y = new Date().getUTCFullYear();
      from = from ?? `${y}-01-01`;
      to = to ?? `${y}-12-31`;
    }
    let lines = filterPosting(await fetchPLLines(from, to));
    if (lines.length === 0 && !range?.from && !range?.to) {
      const lm = await latestMonth();
      if (lm) { from = `${lm.from.slice(0, 4)}-01-01`; to = `${lm.from.slice(0, 4)}-12-31`; lines = filterPosting(await fetchPLLines(from, to)); }
    }
    const needle = opts?.customer?.trim().toLowerCase();
    if (needle) lines = lines.filter((l) => (l.customer ?? '').toLowerCase().includes(needle));

    // Group lines by period key (skip lines with no P&L bucket to keep periods lean).
    const meta = new Map<string, { label: string; from: string; to: string }>();
    const byPeriod = new Map<string, RawLine[]>();
    const byPeriodCustomer = new Map<string, Map<string, RawLine[]>>();
    for (const l of lines) {
      if (!bucket(l.account_type)) continue;
      const date = l.date ?? undefined;
      if (!date) continue;
      const b = periodBucket(date, granularity);
      if (!meta.has(b.key)) meta.set(b.key, { label: b.label, from: b.from, to: b.to });
      (byPeriod.get(b.key) ?? byPeriod.set(b.key, []).get(b.key)!).push(l);
      if (opts?.groupByCustomer) {
        const cust = l.customer && l.customer.trim() ? l.customer.trim() : 'Not specified';
        const cm = byPeriodCustomer.get(b.key) ?? byPeriodCustomer.set(b.key, new Map()).get(b.key)!;
        (cm.get(cust) ?? cm.set(cust, []).get(cust)!).push(l);
      }
    }
    const keys = [...meta.keys()].sort();
    const periods: TrendPeriod[] = keys.map((k) => {
      const m = meta.get(k)!;
      return { period: m.label, from: m.from, to: m.to, ...foldPnL(byPeriod.get(k) ?? []) };
    });
    const byCustomer = opts?.groupByCustomer
      ? keys.map((k) => ({
          period: meta.get(k)!.label,
          customers: [...(byPeriodCustomer.get(k) ?? new Map()).entries()]
            .map(([customer, rows]) => { const p = foldPnL(rows); return { customer, revenue: p.revenue, netIncome: p.netIncome }; })
            .filter((c) => c.revenue !== 0 || c.netIncome !== 0)
            .sort((a, b) => b.revenue - a.revenue),
        }))
      : null;

    return { status: 'ok', data: { granularity, from: from!, to: to!, customer: opts?.customer?.trim() || null, periods, byCustomer } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the books.' };
  }
}

// Point-in-time A/R total + past due and A/P total, plus the warehouse's latest
// ledger date. Shared by getCompanyFinancials.
// What the LEDGER carries for receivables and payables: the balance of the A/R
// and A/P accounts across all posting lines. This is the figure the balance
// sheet and the monthly packets report. The aging lists (open invoices and open
// bills as QuickBooks tracks them) are a separate record and can drift from it,
// for example when old bills were cleared by journal entry instead of being
// marked paid. Where they differ, the ledger is the number to trust.
export interface LedgerControl { receivable: number; payable: number }

export const getLedgerControl = cache(async function getLedgerControl(): Promise<LedgerControl> {
  // One round trip: the database sums A/R and A/P (skipping non-posting entries)
  // instead of this page downloading every receivable and payable line since 2018.
  const { data, error } = await db().rpc('ledger_control_v1', { p_org_id: ORG_ID ?? null });
  if (!error && data) {
    const d = data as { receivable?: number | string; payable?: number | string };
    return { receivable: round2(num(d.receivable)), payable: round2(num(d.payable)) };
  }
  // Fallback: the original line-by-line sum, if the function is unavailable.
  const sum = async (accountType: string, sign: 1 | -1) => {
    const lines = await fetchAll((lo, hi) =>
      scoped(db().from('journal_entry_lines').select('entry_number,customer,account_type,debit,credit,posting,type'))
        .eq('account_type', accountType)
        .range(lo, hi),
    );
    return round2(filterPosting(lines).reduce((t, l) => t + sign * (num(l.debit) - num(l.credit)), 0));
  };
  const [receivable, payable] = await Promise.all([sum('Accounts Receivable', 1), sum('Accounts Payable', -1)]);
  return { receivable, payable };
});

async function cashPosition(): Promise<{ receivables: { total: number; pastDue: number }; payables: { total: number }; asOf: string }> {
  const now = new Date();
  const [{ data: ar }, { data: ap }, { data: latest }] = await Promise.all([
    getOpenInvoices().then((r) => ({ data: r.status === 'ok' ? r.data.invoices.map((i) => ({ open_balance: i.balance, due_date: i.daysPastDue > 0 ? '1970-01-01' : null })) : [] })),
    scoped(db().from('ap_aging').select('open_balance')).gt('open_balance', 0),
    scoped(db().from('journal_entry_lines').select('date')).order('date', { ascending: false }).limit(1).maybeSingle(),
  ]);
  let total = 0, pastDue = 0;
  for (const r of (ar ?? []) as { open_balance: number; due_date: string | null }[]) {
    const b = num(r.open_balance);
    total += b;
    if (r.due_date && new Date(r.due_date) < now) pastDue += b;
  }
  // Payables come from the ledger, not the open-bills list: old bills cleared by
  // journal entry still sit in that list and would overstate what is owed.
  void ap;
  const control = await getLedgerControl().catch(() => null);
  const openBills = ((ap ?? []) as { open_balance: number }[]).reduce((s, r) => s + num(r.open_balance), 0);
  return {
    // Same rule for receivables: the ledger balance is what the books carry.
    receivables: { total: control ? control.receivable : round2(total), pastDue: round2(pastDue) },
    payables: { total: control ? control.payable : round2(openBills) },
    asOf: (latest as { date?: string } | null)?.date ?? '',
  };
}

export interface AgingRow {
  customer: string;
  /** Not yet due. */
  current: number;
  /** Past due by 1 to 30 days. */
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  total: number;
}

// A/R aging by customer, sub-customers rolled up to their parent ("Parent:Sub" →
// "Parent"), bucketed by days past the due date: not yet due, 1-30, 31-60, 61-90 and over 90 — the accounts-receivable view.
export async function getArAging(): Promise<BooksResult<{ rows: AgingRow[]; totals: Omit<AgingRow, 'customer'>; asOf: string; ledgerBalance: number | null; invoices: OpenInvoice[] }>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    // The books' own list of unpaid invoices, not QuickBooks' frozen export.
    const open = await getOpenInvoices();
    if (open.status !== 'ok') return open.status === 'error' ? { status: 'error', message: open.message } : { status: 'not_configured' };
    const map = new Map<string, AgingRow>();
    for (const inv of open.data.invoices) {
      const parent = (inv.customer || 'Not specified').split(':')[0].trim() || 'Not specified';
      const row = map.get(parent) ?? { customer: parent, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, total: 0 };
      const days = inv.daysPastDue;
      row[arBucket(days)] += inv.balance;
      row.total += inv.balance;
      map.set(parent, row);
    }
    const rows = [...map.values()]
      .map((r) => ({ customer: r.customer, current: round2(r.current), d1_30: round2(r.d1_30), d31_60: round2(r.d31_60), d61_90: round2(r.d61_90), d90_plus: round2(r.d90_plus), total: round2(r.total) }))
      .sort((x, y) => y.total - x.total);
    const totals = rows.reduce(
      (t, r) => ({ current: round2(t.current + r.current), d1_30: round2(t.d1_30 + r.d1_30), d31_60: round2(t.d31_60 + r.d31_60), d61_90: round2(t.d61_90 + r.d61_90), d90_plus: round2(t.d90_plus + r.d90_plus), total: round2(t.total + r.total) }),
      { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, total: 0 },
    );
    const ledger = await getLedgerControl().then((c) => c.receivable).catch(() => null);
    return { status: 'ok', data: { rows, totals, asOf: open.data.asOf, ledgerBalance: ledger, invoices: open.data.invoices } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read receivables.' };
  }
}

export interface ApAgingRow {
  vendor: string;
  current: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  total: number;
}

// A/P aging by vendor, bucketed by days past the due date — the payables view.
export async function getApAging(): Promise<BooksResult<{ rows: ApAgingRow[]; totals: Omit<ApAgingRow, 'vendor'>; asOf: string; ledgerBalance: number | null; billCount: number; oldestBill: string | null; newestBill: string | null }>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const data = await fetchAll((lo, hi) =>
      scoped(db().from('ap_aging').select('vendor,due_date,open_balance')).gt('open_balance', 0).range(lo, hi),
    ) as unknown as { vendor: string | null; due_date: string | null; open_balance: number }[];

    const now = Date.now();
    const map = new Map<string, ApAgingRow>();
    for (const r of data) {
      const key = (r.vendor ?? 'Unknown').trim() || 'Unknown';
      const row = map.get(key) ?? { vendor: key, current: 0, d31_60: 0, d61_90: 0, d90_plus: 0, total: 0 };
      const bal = num(r.open_balance);
      const days = r.due_date ? Math.floor((now - new Date(r.due_date).getTime()) / 86_400_000) : 0;
      if (days <= 30) row.current += bal;
      else if (days <= 60) row.d31_60 += bal;
      else if (days <= 90) row.d61_90 += bal;
      else row.d90_plus += bal;
      row.total += bal;
      map.set(key, row);
    }
    const rows = [...map.values()]
      .map((r) => ({ vendor: r.vendor, current: round2(r.current), d31_60: round2(r.d31_60), d61_90: round2(r.d61_90), d90_plus: round2(r.d90_plus), total: round2(r.total) }))
      .sort((a, b) => b.total - a.total);
    const totals = rows.reduce(
      (s, r) => ({ current: round2(s.current + r.current), d31_60: round2(s.d31_60 + r.d31_60), d61_90: round2(s.d61_90 + r.d61_90), d90_plus: round2(s.d90_plus + r.d90_plus), total: round2(s.total + r.total) }),
      { current: 0, d31_60: 0, d61_90: 0, d90_plus: 0, total: 0 },
    );
    const dated = await fetchAll((lo, hi) => scoped(db().from('ap_aging').select('date')).gt('open_balance', 0).range(lo, hi)) as unknown as { date: string | null }[];
    const dates = dated.map((d) => d.date).filter((d): d is string => Boolean(d)).sort();
    const ledger = await getLedgerControl().then((c) => c.payable).catch(() => null);
    return { status: 'ok', data: { rows, totals, asOf: '', ledgerBalance: ledger, billCount: dated.length, oldestBill: dates[0] ?? null, newestBill: dates[dates.length - 1] ?? null } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read payables.' };
  }
}

export interface BalanceSheetLine { account: string; amount: number }
export interface BalanceSheet {
  asOf: string;
  assets: BalanceSheetLine[];
  liabilities: BalanceSheetLine[];
  equity: BalanceSheetLine[];
  netIncome: number;          // all earnings not yet closed into an equity account
  priorYearsIncome: number;   // the part of netIncome earned before this year
  yearToDateIncome: number;   // the part earned this calendar year, through asOf
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number; // includes current-period net income
}

// Balance sheet as of a date (default today), via the warehouse RPC. Current
// earnings (net income) fold into total equity, so Assets = Liabilities + Equity.
export async function getBalanceSheet(asOf?: string): Promise<BooksResult<BalanceSheet>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const now = new Date();
    const date = asOf ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
    // The prior-year-end sheet is only needed for the income split; ask for both at once.
    const priorEnd = `${Number(date.slice(0, 4)) - 1}-12-31`;
    const [{ data, error }, prior] = await Promise.all([
      db().rpc('get_balance_sheet', { p_org_id: RPC_ORG, p_asof: date }),
      db().rpc('get_balance_sheet', { p_org_id: RPC_ORG, p_asof: priorEnd }),
    ]);
    if (error) throw new Error(error.message);
    const d = (data ?? {}) as { assets?: BalanceSheetLine[]; liabilities?: BalanceSheetLine[]; equity?: BalanceSheetLine[]; net_income?: number };
    const assets = (d.assets ?? []).map((l) => ({ account: l.account, amount: num(l.amount) }));
    const liabilities = (d.liabilities ?? []).map((l) => ({ account: l.account, amount: num(l.amount) }));
    const equity = (d.equity ?? []).map((l) => ({ account: l.account, amount: num(l.amount) }));
    const netIncome = num(d.net_income);
    // The ledger holds every year since 2018 and prior years were never closed
    // into Retained Earnings, so the RPC's net income is all-time. Split it at
    // last December 31 so the page can say which part belongs to this year.
    const priorYearsIncome = prior.error ? 0 : num((prior.data as { net_income?: number } | null)?.net_income);
    const yearToDateIncome = round2(netIncome - priorYearsIncome);
    const totalAssets = round2(assets.reduce((s, l) => s + l.amount, 0));
    const totalLiabilities = round2(liabilities.reduce((s, l) => s + l.amount, 0));
    const totalEquity = round2(equity.reduce((s, l) => s + l.amount, 0) + netIncome);
    return { status: 'ok', data: { asOf: date, assets, liabilities, equity, netIncome, priorYearsIncome, yearToDateIncome, totalAssets, totalLiabilities, totalEquity } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the balance sheet.' };
  }
}

export interface CashFlow {
  from: string;
  to: string;
  dueReceivables: { customer: string; amount: number; dueDate: string | null; number: string | null }[];
  payables: { vendor: string; amount: number; dueDate: string | null; number: string | null }[];
  summary: { dueIn: number; owedOut: number; net: number };
  /** Plain-words notes on what was left out and why, shown on the forecast. */
  notes: string[];
}

// Forward cash view: open receivables (money due in, by due date) and what is
// owed out. Receivables come from the books' own open invoices. Payables follow
// the ledger: QuickBooks' old open-bill list is left over from before the move and
// is only used when it agrees with the ledger. Optional window filters by due date.
export async function getCashFlow(range?: { from?: string; to?: string }): Promise<BooksResult<CashFlow>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const [openRes, apRes, control] = await Promise.all([
      getOpenInvoices(),
      scoped(db().from('ap_aging').select('vendor,due_date,open_balance,number')).gt('open_balance', 0),
      getLedgerControl().catch(() => null),
    ]);
    if (openRes.status === 'error') throw new Error(openRes.message);

    const inWindow = (due: string | null): boolean => {
      if (!range?.from && !range?.to) return true;
      if (!due) return false;
      if (range?.from && due < range.from) return false;
      if (range?.to && due > range.to) return false;
      return true;
    };

    const dueReceivables = (openRes.status === 'ok' ? openRes.data.invoices : [])
      .filter((i) => i.balance > 0 && inWindow(i.due))
      .map((i) => ({ customer: (i.customer.split(':')[0] || '').trim() || 'Not specified', amount: round2(i.balance), dueDate: i.due, number: i.number || null }))
      .sort((a, b) => b.amount - a.amount);

    const bills = ((apRes.data ?? []) as { vendor: string | null; due_date: string | null; open_balance: number; number: string | null }[])
      .map((r) => ({ vendor: r.vendor ?? 'Unknown', amount: round2(num(r.open_balance)), dueDate: r.due_date, number: r.number ?? null }));
    const billsTotal = round2(bills.reduce((t, b) => t + b.amount, 0));
    const notes: string[] = [];
    let owed = bills;
    if (control && Math.abs(control.payable - billsTotal) >= 1) {
      const usdN = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
      owed = control.payable > 0.005 ? [{ vendor: 'Payables per the books', amount: round2(control.payable), dueDate: null, number: null }] : [];
      notes.push(`The old open-bill list (${usdN(billsTotal)}) is left over from QuickBooks and is not carried in the ledger, so the forecast uses what the books say is owed: ${usdN(control.payable)}.`);
    }
    const payables = owed.filter((b) => inWindow(b.dueDate)).sort((a, b) => b.amount - a.amount);

    const dueIn = round2(dueReceivables.reduce((s, r) => s + r.amount, 0));
    const owedOut = round2(payables.reduce((s, r) => s + r.amount, 0));
    return {
      status: 'ok',
      data: {
        from: range?.from ?? '', to: range?.to ?? '',
        dueReceivables, payables,
        summary: { dueIn, owedOut, net: round2(dueIn - owedOut) },
        notes,
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the cash calendar.' };
  }
}

/** Date of the latest bank posting in the books, so cash is never read as fresher than it is. */
export async function getCashFreshness(): Promise<string | null> {
  if (!booksConfigured()) return null;
  try {
    const { data } = await scoped(db().from('journal_entry_lines').select('date')).eq('account_type', 'Bank').order('date', { ascending: false }).limit(1).maybeSingle();
    const d = (data as { date?: string } | null)?.date;
    return d ? String(d).slice(0, 10) : null;
  } catch {
    return null;
  }
}

// How current the books are: the latest ledger date and row count. The warehouse
// is synced from QuickBooks on the I AM CFO side; this reports freshness rather
// than triggering a sync.
export async function getBooksFreshness(): Promise<BooksResult<{ asOf: string; lineCount: number }>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const [{ data: latest }, { count }] = await Promise.all([
      scoped(db().from('journal_entry_lines').select('date')).order('date', { ascending: false }).limit(1).maybeSingle(),
      scoped(db().from('journal_entry_lines').select('*', { count: 'exact', head: true })),
    ]);
    return { status: 'ok', data: { asOf: (latest as { date?: string } | null)?.date ?? '', lineCount: count ?? 0 } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read the books.' };
  }
}

// ---- Cash-flow statement (the direct / offset method — "our way") -----------
// This is exactly how the I AM CFO and pdslogix.net cash-flow pages compute it:
// take every journal entry that touches a Bank account, look at its OFFSETTING
// (non-cash) lines, and read each line's cash_effect = credit − debit (a credit
// on the offset = cash in). Group by the offset account, classify each account
// into operating / investing / financing / transfer by its account_type. Pure
// bank-to-bank transfers have no offset line, so they net to zero automatically.
// We call the org's own get_cash_flow_offset_rows RPC so the math is identical
// to the dashboards and reconciles to QuickBooks' Statement of Cash Flows.

interface OffsetRow {
  account: string | null;
  account_type: string | null;
  report_category: string | null;
  cash_effect: number | null;
  name?: string | null;
  memo?: string | null;
  entry_number?: string | null;
}

const CUTOVER_ADJUSTMENT = /true-?up|zero[ -]?out|reverses 0\d[ab]|cutover/i;
function isCutoverAdjustment(r: { entry_number?: string | null; memo?: string | null }): boolean {
  return CUTOVER_ADJUSTMENT.test(`${r.entry_number ?? ''} ${r.memo ?? ''}`);
}

export type CashFlowSection = 'operating' | 'investing' | 'financing' | 'transfer';

// classifyTransaction, ported from pdslogix's cash-flow page (credit cards →
// financing, matching pdslogix — the platform variant puts them in operating).
function classifySection(accountType: string | null, reportCategory: string | null, account?: string | null): CashFlowSection {
  if ((reportCategory ?? '').toLowerCase() === 'transfer') return 'transfer';
  // Money put into or taken out of investments (a brokerage, say) is investing, whatever type the account was given.
  if (/\binvestments?\b|brokerage|robinhood/i.test(account ?? '')) return 'investing';
  const at = (accountType ?? '').toLowerCase();
  if (at.includes('accounts payable') || at.includes('a/p')) return 'operating';
  if (at.includes('fixed asset') || at.includes('long term asset')) return 'investing';
  if (at.includes('equity') || at.includes('long term liab') || at.includes('credit card') || at.includes('line of credit')) return 'financing';
  return 'operating';
}

// Within operating, is this offset a cash inflow line (money in) vs outflow?
function isOperatingInflow(accountType: string | null): boolean {
  const at = (accountType ?? '').toLowerCase();
  const payable = at.includes('accounts payable') || at.includes('a/p');
  return (at.includes('income') || at.includes('current asset') || at.includes('accounts receivable') || at.includes('a/r')) && !payable;
}

export interface CashFlowLine { account: string; section: CashFlowSection; amount: number; /** Who it came from or went to (receivables: by customer), biggest first. */ breakdown?: { name: string; amount: number }[] }
export interface CashFlowStatement {
  period: string;
  from: string;
  to: string;
  operating: number;
  investing: number;
  financing: number;
  transfer: number;
  netChange: number;
  cashAtBeginning: number | null; // null when the period predates the cash anchor
  cashAtEnd: number | null;
  /** Cash effect of cutover true-ups/reversals kept off the statement, so the statement can still be tied to the bank balances. */
  excludedAdjustments: number;
  operatingInflows: CashFlowLine[];
  operatingOutflows: CashFlowLine[];
  investingLines: CashFlowLine[];
  financingLines: CashFlowLine[];
}

// Net cash movement (Σ debit − credit on cash/bank lines) over an inclusive date
// range. Used to roll the cash anchor forward to a period's begin/end balance.
async function sumCashMovement(fromInclusive: string, toInclusive: string): Promise<number> {
  if (toInclusive < fromInclusive) return 0;
  // The database sums it; the old way downloaded every cash line in the range.
  const { data, error } = await db().rpc('ledger_cash_movement_v1', { p_from: fromInclusive, p_to: toInclusive, p_org_id: ORG_ID ?? null });
  if (!error && data !== null && data !== undefined) return num(data);
  const rows = await fetchAll((lo, hi) =>
    scoped(db().from('journal_entry_lines').select('debit,credit'))
      .eq('is_cash_account', true)
      .gte('date', fromInclusive)
      .lte('date', toInclusive)
      .range(lo, hi),
  );
  return rows.reduce((s, r) => s + num(r.debit) - num(r.credit), 0);
}

// A true Statement of Cash Flows for a period (direct/offset method). Defaults to
// the current month, falling back to the most recent month with activity.
export async function getCashFlowStatement(range?: { from?: string; to?: string }): Promise<BooksResult<CashFlowStatement>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    let from = range?.from, to = range?.to;
    if (!from || !to) {
      const r = monthRange(new Date());
      from = from ?? r.from;
      to = to ?? r.to;
    }
    const run = async (f: string, t: string): Promise<OffsetRow[]> => {
      const { data, error } = await db().rpc('get_cash_flow_offset_rows', {
        p_org_id: RPC_ORG, p_start_date: f, p_end_date: t, p_bank_account: null, p_properties: null,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as OffsetRow[];
    };
    let rows = await run(from!, to!);
    if (rows.length === 0 && !range?.from && !range?.to) {
      const lm = await latestMonth();
      if (lm) { from = lm.from; to = lm.to; rows = await run(from, to); }
    }

    // Sum by account within each section (so we can show the drivers).
    const perAccount = new Map<string, CashFlowLine>();
    let operating = 0, investing = 0, financing = 0, transfer = 0, excluded = 0;
    const byName = new Map<string, Map<string, number>>(); // account -> customer -> cash effect
    const opInflow = new Map<string, CashFlowLine>();
    const opOutflow = new Map<string, CashFlowLine>();
    for (const r of rows) {
      // Cutover true-ups, reversals and zero-outs fix balances; they are not money moving through the bank.
      if (isCutoverAdjustment(r)) { excluded += num(r.cash_effect); continue; }
      const amt = num(r.cash_effect);
      const account = (r.account && r.account.trim()) || r.account_type || 'Other';
      const section = classifySection(r.account_type, r.report_category, account);
      if (section === 'operating') operating += amt;
      else if (section === 'investing') investing += amt;
      else if (section === 'financing') financing += amt;
      else transfer += amt;

      const bucket = section === 'operating' ? (isOperatingInflow(r.account_type) ? opInflow : opOutflow) : perAccount;
      if (section === 'operating' && /receivable|a\/r/i.test(r.account_type ?? '')) {
        const who = (r.name && r.name.trim()) || 'No customer on the entry';
        const m = byName.get(account) ?? new Map<string, number>();
        m.set(who, round2((m.get(who) ?? 0) + amt));
        byName.set(account, m);
      }
      const key = `${section}:${account}`;
      const existing = bucket.get(section === 'operating' ? account : key);
      if (existing) existing.amount = round2(existing.amount + amt);
      else bucket.set(section === 'operating' ? account : key, { account, section, amount: round2(amt) });
    }

    const sortDesc = (m: Map<string, CashFlowLine>) => [...m.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    const lines = sortDesc(perAccount);
    const netChange = round2(operating + investing + financing + transfer);

    // Absolute cash begin/end: roll the known cash anchor forward with the exact
    // ledger movement. Only when the period starts on/after the anchor date.
    // Cash on hand comes from the balance sheet, the same bank balances the Balance Sheet tab shows,
    // not from a rolled-forward anchor (which had drifted far from the bank accounts).
    const bankTotal = async (asOf: string) => {
      const bs = await getBalanceSheet(asOf);
      if (bs.status !== 'ok') return null;
      return round2(bs.data.assets.filter((l) => /checking|saving|bank|cash/i.test(l.account)).reduce((t, l) => t + l.amount, 0));
    };
    const [cashAtBeginning, cashAtEnd] = await Promise.all([bankTotal(dayBefore(from!)), bankTotal(to!)]);

    return {
      status: 'ok',
      data: {
        period: periodLabel(from!, to!),
        from: from!, to: to!,
        operating: round2(operating),
        investing: round2(investing),
        financing: round2(financing),
        transfer: round2(transfer),
        netChange,
        cashAtBeginning,
        cashAtEnd,
        excludedAdjustments: round2(excluded),
        operatingInflows: sortDesc(opInflow).map((l) => {
          const m = byName.get(l.account);
          return m ? { ...l, breakdown: [...m].map(([name, amount]) => ({ name, amount })).filter((x) => x.amount !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)) } : l;
        }),
        operatingOutflows: sortDesc(opOutflow),
        investingLines: lines.filter((l) => l.section === 'investing'),
        financingLines: lines.filter((l) => l.section === 'financing'),
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not build the cash-flow statement.' };
  }
}


// ---- Drill-down: the entries behind one account's number --------------------

export interface AccountLine {
  date: string;
  type: string | null;
  number: string | null;
  name: string | null;
  memo: string | null;
  klass: string | null;
  debit: number;
  credit: number;
  entry: string | null;      // the journal entry this line belongs to
  account: string;
}

export interface AccountDetail {
  account: string;
  from: string | null;
  to: string;
  accountType: string | null;
  lines: AccountLine[];      // newest first, capped
  lineCount: number;         // every posting line in the window
  totalDebit: number;
  totalCredit: number;
  net: number;               // in the account's natural direction (income and liabilities: credit minus debit)
}

const CREDIT_NORMAL = /income|revenue|liabilit|equity|payable|credit card/i;

/** Every posting line for one account in a window. `from` omitted = since the start of the books. */
export interface AccountDetailOpts {
  types?: string[];                 // every account of these types (Income, Bank, ...)
  name?: string;                    // only this customer or vendor, and sub-customers under it
  norm?: 'debit' | 'credit';        // the natural direction for the net
  title?: string;
}

export async function getAccountDetail(account: string | string[] | null, range: { from?: string; to: string }, cap = 500, opts: AccountDetailOpts = {}): Promise<BooksResult<AccountDetail>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    type Row = RawLine & { number: string | null; name: string | null; vendor: string | null; memo: string | null; class: string | null };
    const rows = (await fetchAll((lo, hi) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q: any = scoped(db().from('journal_entry_lines').select('entry_number,customer,vendor,name,account,account_type,debit,credit,posting,type,date,number,memo,class'))
        .lte('date', range.to);
      if (Array.isArray(account)) q = q.in('account', account);
      else if (account) q = q.eq('account', account);
      if (opts.types?.length) q = q.in('account_type', opts.types);
      const who = (opts.name ?? '').replace(/["\\%_]/g, '').trim();
      if (who) q = q.or(`customer.like."${who}%",name.like."${who}%",vendor.like."${who}%"`);
      if (range.from) q = q.gte('date', range.from);
      return q.order('date', { ascending: false }).range(lo, hi);
    })) as Row[];
    const posting = filterPosting(rows);
    const totalDebit = round2(posting.reduce((t, l) => t + num(l.debit), 0));
    const totalCredit = round2(posting.reduce((t, l) => t + num(l.credit), 0));
    const kinds = new Set(posting.map((l) => l.account_type).filter(Boolean));
    const accountType = kinds.size > 1 ? null : (posting[0]?.account_type ?? rows[0]?.account_type ?? null);
    const creditNormal = opts.norm ? opts.norm === 'credit' : CREDIT_NORMAL.test(accountType ?? '');
    return {
      status: 'ok',
      data: {
        account: opts.title ?? (typeof account === 'string' ? account : 'Selected accounts'),
        from: range.from ?? null,
        to: range.to,
        accountType,
        lineCount: posting.length,
        totalDebit,
        totalCredit,
        net: round2(creditNormal ? totalCredit - totalDebit : totalDebit - totalCredit),
        lines: posting.slice(0, cap).map((l) => ({
          date: String(l.date ?? '').slice(0, 10),
          entry: (l as { entry_number?: string | null }).entry_number ?? null,
          account: String((l as { account?: string | null }).account ?? ''),
          type: l.type,
          number: l.number,
          name: l.name || l.customer || l.vendor || null,
          memo: l.memo,
          klass: l.class,
          debit: num(l.debit),
          credit: num(l.credit),
        })),
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read that account.' };
  }
}


// ---- The I AM CFO ledger's own documents ------------------------------------
// QuickBooks was retired for PDS on 2026-11-19: the I AM CFO ledger is the
// system of record. Open invoices, single invoices, payments and new invoices
// all go through the ledger's own functions in this same database. The
// ar_aging_detail / ap_aging tables are QuickBooks' last export and are frozen.

export interface OpenInvoice {
  number: string;
  customer: string;
  location: string | null;
  date: string;
  due: string | null;
  total: number;
  balance: number;
  daysPastDue: number;
  source: string | null; // 'native' = entered in I AM CFO, 'qbo_migration' = carried over
}

export async function getOpenInvoices(customer?: string): Promise<BooksResult<{ asOf: string; totalOpen: number; invoices: OpenInvoice[] }>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const { data, error } = await db().rpc('ledger_open_invoices_v1', { p_customer: customer?.trim() || null });
    if (error) throw new Error(error.message);
    const d = (data ?? {}) as { asOf?: string; totalOpen?: number; invoices?: Record<string, unknown>[] };
    const invoices = (d.invoices ?? []).map((i) => ({
      number: String(i.number ?? ''),
      customer: String(i.customer ?? 'Not specified'),
      location: (i.location as string | null) ?? null,
      date: String(i.date ?? ''),
      due: (i.due as string | null) ?? null,
      total: num(i.total),
      balance: num(i.balance),
      daysPastDue: Math.max(0, Math.round(num(i.daysPastDue))),
      source: (i.source as string | null) ?? null,
    }));
    return { status: 'ok', data: { asOf: d.asOf ?? new Date().toISOString().slice(0, 10), totalOpen: round2(num(d.totalOpen) || invoices.reduce((t, i) => t + i.balance, 0)), invoices } };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read open invoices.' };
  }
}

export async function getLedgerInvoice(number: string): Promise<BooksResult<unknown>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const { data, error } = await db().rpc('ledger_invoice_v1', { p_invoice_number: number.trim() });
    if (error) throw new Error(error.message);
    return { status: 'ok', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read that invoice.' };
  }
}

export const ledgerWriteConfigured = (): boolean => booksConfigured() && Boolean(process.env.LEDGER_WRITE_KEY);

export interface LedgerWrite { ok: boolean; wrote: boolean; status: string | null; message: string; data: unknown }

/** Call one of the ledger's write functions. With confirm false it only previews. */
export async function ledgerWrite(fn: 'ledger_create_invoice_v1' | 'ledger_record_payment_v1', args: Record<string, unknown>, confirm: boolean): Promise<LedgerWrite> {
  if (!booksConfigured()) return { ok: false, wrote: false, status: null, message: 'The books are not connected.', data: null };
  const key = process.env.LEDGER_WRITE_KEY;
  if (!key) return { ok: false, wrote: false, status: null, message: 'This site can read the books but is not set up to write to them yet: its ledger write key is missing.', data: null };
  try {
    const { data, error } = await db().rpc(fn, { p_key: key, ...args, p_confirm: confirm });
    if (error) throw new Error(error.message);
    const d = (data ?? {}) as { status?: string; reason?: string; message?: string };
    const status = d.status ?? null;
    if (status && ['rejected', 'not_found', 'already_posted'].includes(status)) {
      return { ok: false, wrote: false, status, message: d.reason || d.message || `The books refused this (${status}).`, data };
    }
    const wrote = Boolean(status && ['posted', 'created', 'updated'].includes(status));
    return { ok: true, wrote, status, message: d.message || (wrote ? 'Posted to the books.' : 'Preview only; nothing was posted.'), data };
  } catch (e) {
    return { ok: false, wrote: false, status: null, message: e instanceof Error ? e.message : 'The books did not answer.', data: null };
  }
}


// ---- One journal entry in full ----------------------------------------------

export interface EntryLine { account: string; accountType: string | null; name: string | null; klass: string | null; memo: string | null; debit: number; credit: number }
export interface EntryDetail {
  entry: string;
  date: string;
  type: string | null;
  number: string | null;
  source: 'I AM CFO' | 'QuickBooks history';
  writtenAt: string | null;
  totalDebit: number;
  totalCredit: number;
  lines: EntryLine[];
  /** Older QuickBooks numbers are shared by unrelated transactions. When one is asked for without a date, these are the transactions behind it and `lines` is empty. */
  choices: { date: string; type: string | null }[];
}

/** Both sides of one journal entry, so any number can be traced to what was booked.
 *  Pass the date (and type) from the row you came from: legacy JE- numbers repeat across transactions. */
export async function getEntryDetail(entry: string, pick: { date?: string; type?: string } = {}): Promise<BooksResult<EntryDetail | null>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  try {
    const { data, error } = await scoped(
      db().from('journal_entry_lines').select('entry_number,line_sequence,date,type,number,name,customer,vendor,class,memo,account,account_type,debit,credit,source,created_at'),
    ).eq('entry_number', entry.trim()).order('date', { ascending: true }).order('line_sequence', { ascending: true }).limit(500);
    if (error) throw new Error(error.message);
    const all = (data ?? []) as Record<string, unknown>[];
    if (!all.length) return { status: 'ok', data: null };
    const day = (r: Record<string, unknown>) => String(r.date ?? '').slice(0, 10);
    const seen = new Map<string, { date: string; type: string | null }>();
    for (const r of all) seen.set(`${day(r)}|${r.type ?? ''}`, { date: day(r), type: (r.type as string | null) ?? null });
    const choices = [...seen.values()];
    let rows = all;
    if (pick.date) rows = rows.filter((r) => day(r) === pick.date && (pick.type === undefined || (r.type ?? '') === pick.type));
    else if (choices.length === 1) rows = all;
    else rows = [];
    if (pick.date && !rows.length) return { status: 'ok', data: null };
    const lines = rows.map((r) => ({
      account: String(r.account ?? ''),
      accountType: (r.account_type as string | null) ?? null,
      name: ((r.name || r.customer || r.vendor) as string | null) ?? null,
      klass: (r.class as string | null) ?? null,
      memo: (r.memo as string | null) ?? null,
      debit: num(r.debit),
      credit: num(r.credit),
    }));
    const head = rows[0] ?? all[0];
    return {
      status: 'ok',
      data: {
        choices: rows.length ? [] : choices,
        entry: String(head.entry_number),
        date: String(head.date ?? '').slice(0, 10),
        type: (head.type as string | null) ?? null,
        number: (head.number as string | null) ?? null,
        source: head.source === 'iamcfo' ? 'I AM CFO' : 'QuickBooks history',
        writtenAt: (head.created_at as string | null) ?? null,
        totalDebit: round2(lines.reduce((t, l) => t + l.debit, 0)),
        totalCredit: round2(lines.reduce((t, l) => t + l.credit, 0)),
        lines,
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Could not read that entry.' };
  }
}

export interface InvoiceDetail {
  number: string; customer: string; location: string | null; date: string; due: string | null; terms: string | null;
  memo: string | null; status: string; total: number; balance: number; source: string | null; ledgerEntry: string | null;
  lines: { description: string | null; product: string | null; klass: string | null; qty: number; rate: number; amount: number }[];
  payments: { date: string | null; amount: number; reference: string | null; entry: string | null; bank: string | null; reversed: boolean }[];
}

/** One invoice with its lines and the payments applied to it. */
export async function getInvoiceDetail(number: string): Promise<BooksResult<InvoiceDetail | null>> {
  const res = await getLedgerInvoice(number);
  if (res.status !== 'ok') return res;
  const d = (res.data ?? {}) as { invoice?: Record<string, unknown>; lines?: Record<string, unknown>[]; payments?: Record<string, unknown>[]; ledgerEntry?: string | null };
  const inv = d.invoice;
  if (!inv || !inv.invoice_number) return { status: 'ok', data: null };
  return {
    status: 'ok',
    data: {
      number: String(inv.invoice_number),
      customer: String(inv.customer ?? ''),
      location: (inv.location as string | null) ?? null,
      date: String(inv.invoice_date ?? '').slice(0, 10),
      due: inv.due_date ? String(inv.due_date).slice(0, 10) : null,
      terms: (inv.terms as string | null) ?? null,
      memo: (inv.memo as string | null) ?? null,
      status: String(inv.status ?? ''),
      total: num(inv.total),
      balance: num(inv.balance),
      source: (inv.source as string | null) ?? null,
      ledgerEntry: d.ledgerEntry ?? null,
      lines: (d.lines ?? []).map((l) => ({
        description: (l.description as string | null) ?? null,
        product: (l.product_service as string | null) ?? null,
        klass: (l.class as string | null) ?? null,
        qty: num(l.qty), rate: num(l.rate), amount: num(l.amount),
      })),
      payments: (d.payments ?? []).map((p) => ({
        date: (p.date ?? p.payment_date) ? String(p.date ?? p.payment_date).slice(0, 10) : null,
        amount: num(p.amount ?? p.applied ?? p.amount_applied),
        reference: ((p.reference ?? p.ref) as string | null) ?? null,
        entry: ((p.entryNumber ?? p.ledgerEntry ?? p.entry_number) as string | null) ?? null,
        bank: (p.bank as string | null) ?? null,
        reversed: Boolean(p.reversedBy),
      })),
    },
  };
}


// ---- Books Health -----------------------------------------------------------
// Checks that the books agree with themselves, so a number that drifts is caught
// the day it drifts instead of when someone reads a report. Everything here reads
// the ledger; nothing is written. The checks are plain comparisons of figures the
// app already shows, so a red row always points at two numbers that should match.

export type HealthStatus = 'ok' | 'warn' | 'fail' | 'pending';
export interface HealthCheck {
  key: string;
  title: string;
  status: HealthStatus;
  /** One line a person can read at a glance. */
  summary: string;
  /** The figures that were compared, so the result can be checked. */
  rows?: { label: string; value: string }[];
  /** Where to look when it is not green. */
  href?: string;
}
export interface BooksHealth { asOf: string; checks: HealthCheck[]; failing: number; warning: number }

const TOLERANCE = 0.005; // half a cent: two figures that differ by more are not the same figure
const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const differs = (a: number, b: number) => Math.abs(round2(a) - round2(b)) > TOLERANCE;
// The only thing PDS should owe is wages it has accrued but not yet paid.
const ALLOWED_LIABILITY = /wage|payroll/i;

async function checkReceivables(): Promise<HealthCheck> {
  const base = { key: 'ar', title: 'Receivables tie out', href: '/crm/financials/ar' };
  const [control, open, bs] = await Promise.all([getLedgerControl(), getOpenInvoices(), getBalanceSheet()]);
  if (open.status !== 'ok' || bs.status !== 'ok') return { ...base, status: 'pending', summary: 'Could not read the invoice list or the balance sheet.' };
  const sheet = round2(bs.data.assets.filter((l) => /receivable|a\/r/i.test(l.account)).reduce((t, l) => t + l.amount, 0));
  const rows = [
    { label: 'A/R in the ledger', value: money(control.receivable) },
    { label: 'Open invoices added up', value: money(open.data.totalOpen) },
    { label: 'A/R on the balance sheet', value: money(sheet) },
  ];
  const bad = differs(control.receivable, open.data.totalOpen) || differs(control.receivable, sheet);
  return bad
    ? { ...base, status: 'fail', rows, summary: `The three A/R figures do not match; the ledger is ${money(Math.abs(control.receivable - open.data.totalOpen))} away from the open invoices.` }
    : { ...base, status: 'ok', rows, summary: `Ledger, open invoices and balance sheet all say ${money(control.receivable)}.` };
}

async function checkPayables(): Promise<HealthCheck> {
  const base = { key: 'ap', title: 'Payables are only wages', href: '/crm/financials/ap' };
  const [control, bs] = await Promise.all([getLedgerControl(), getBalanceSheet()]);
  if (bs.status !== 'ok') return { ...base, status: 'pending', summary: 'Could not read the balance sheet.' };
  const owed = bs.data.liabilities.filter((l) => Math.abs(l.amount) >= TOLERANCE);
  const other = owed.filter((l) => !ALLOWED_LIABILITY.test(l.account));
  const rows = [
    { label: 'Total owed (balance sheet)', value: money(bs.data.totalLiabilities) },
    { label: 'Vendor payables (A/P account)', value: money(control.payable) },
    ...other.map((l) => ({ label: l.account, value: money(l.amount) })),
  ];
  if (Math.abs(control.payable) >= TOLERANCE) return { ...base, status: 'fail', rows, summary: `The vendor A/P account carries ${money(control.payable)}. PDS does not run vendor bills through A/P.` };
  if (other.length) return { ...base, status: 'warn', rows, summary: `${other.length} liability account${other.length === 1 ? '' : 's'} besides wages carr${other.length === 1 ? 'ies' : 'y'} a balance.` };
  return { ...base, status: 'ok', rows, summary: owed.length ? `Only wages payable is owed (${money(bs.data.totalLiabilities)}).` : 'Nothing is owed on the books.' };
}

async function checkBalanceSheet(): Promise<HealthCheck> {
  const base = { key: 'bs', title: 'Balance sheet balances', href: '/crm/financials/balance-sheet' };
  const bs = await getBalanceSheet();
  if (bs.status !== 'ok') return { ...base, status: 'pending', summary: 'Could not read the balance sheet.' };
  const { totalAssets, totalLiabilities, totalEquity } = bs.data;
  const gap = round2(totalAssets - totalLiabilities - totalEquity);
  const rows = [
    { label: 'Assets', value: money(totalAssets) },
    { label: 'Liabilities', value: money(totalLiabilities) },
    { label: 'Equity (with earnings)', value: money(totalEquity) },
  ];
  return Math.abs(gap) > TOLERANCE
    ? { ...base, status: 'fail', rows, summary: `Assets are ${money(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than liabilities plus equity. Debits and credits do not match somewhere.` }
    : { ...base, status: 'ok', rows, summary: 'Assets equal liabilities plus equity.' };
}

async function checkCashFlow(): Promise<HealthCheck> {
  const base = { key: 'cash', title: 'Cash flow ties to the bank balances', href: '/crm/financials/cash-flow' };
  const now = new Date();
  const month = monthRange(now);
  const today = now.toISOString().slice(0, 10);
  const periods = [
    { label: 'This month', from: month.from, to: month.to < today ? month.to : today },
    { label: 'Year to date', from: `${now.getUTCFullYear()}-01-01`, to: today },
  ];
  const results = await Promise.all(periods.map((p) => getCashFlowStatement({ from: p.from, to: p.to })));
  const rows: { label: string; value: string }[] = [];
  let worst = 0;
  for (let i = 0; i < periods.length; i++) {
    const r = results[i];
    if (r.status !== 'ok' || r.data.cashAtBeginning == null || r.data.cashAtEnd == null) {
      return { ...base, status: 'pending', summary: 'Could not read the cash flow or the bank balances.' };
    }
    // Cutover true-ups are kept off the statement on purpose; add them back so the
    // statement is tied to the bank balances, and show the amount so it is visible.
    const expected = round2(r.data.cashAtBeginning + r.data.netChange + r.data.excludedAdjustments);
    const gap = round2(r.data.cashAtEnd - expected);
    worst = Math.max(worst, Math.abs(gap));
    rows.push({ label: `${periods[i].label}: opening cash + net change`, value: money(round2(r.data.cashAtBeginning + r.data.netChange)) });
    if (Math.abs(r.data.excludedAdjustments) >= TOLERANCE) rows.push({ label: `${periods[i].label}: cutover entries kept off the statement`, value: money(r.data.excludedAdjustments) });
    rows.push({ label: `${periods[i].label}: bank balances at the end`, value: money(r.data.cashAtEnd) });
  }
  return worst > TOLERANCE
    ? { ...base, status: 'fail', rows, summary: `Cash flow is off the bank balances by ${money(worst)}. Something moved cash without showing on the statement, or the reverse.` }
    : { ...base, status: 'ok', rows, summary: 'Opening cash plus net change, plus the cutover entries kept off the statement, equals the bank balances, this month and year to date.' };
}

async function checkPayees(): Promise<HealthCheck> {
  const base = { key: 'payee', title: 'Spending has a payee', href: '/crm/financials/pnl' };
  const year = new Date().getUTCFullYear();
  const lines = (await fetchAll((lo, hi) =>
    scoped(db().from('journal_entry_lines').select('entry_number,account,account_type,name,vendor,debit,credit,posting,type,date'))
      .gte('date', `${year}-01-01`)
      .in('account_type', ['Expense', 'Cost of Goods Sold', 'Other Expense'])
      .order('date', { ascending: true })
      .order('entry_number', { ascending: true })
      .range(lo, hi),
  )) as unknown as (RawLine & { name: string | null; vendor: string | null })[];
  const spend = filterPosting(lines).filter((l) => num(l.debit) - num(l.credit) > 0);
  const total = round2(spend.reduce((t, l) => t + num(l.debit) - num(l.credit), 0));
  const blank = spend.filter((l) => !(l.name ?? '').trim() && !(l.vendor ?? '').trim());
  const blankAmt = round2(blank.reduce((t, l) => t + num(l.debit) - num(l.credit), 0));
  const byAccount = new Map<string, number>();
  for (const l of blank) byAccount.set(l.account ?? 'Unknown', (byAccount.get(l.account ?? 'Unknown') ?? 0) + num(l.debit) - num(l.credit));
  const top = [...byAccount].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, v]) => ({ label, value: money(round2(v)) }));
  const rows = [
    { label: `${year} spending lines`, value: String(spend.length) },
    { label: 'Lines with no payee', value: `${blank.length} (${money(blankAmt)})` },
    ...top,
  ];
  if (!blank.length) return { ...base, status: 'ok', rows, summary: `Every ${year} spending line names who was paid.` };
  const share = total > 0 ? Math.round((blankAmt / total) * 100) : 0;
  return { ...base, status: 'warn', rows, summary: `${blank.length} spending lines (${money(blankAmt)}, ${share}% of ${year} spending) do not say who was paid. Year-end 1099s and vendor reports cannot see them.` };
}

async function checkFreshness(): Promise<HealthCheck> {
  const base = { key: 'fresh', title: 'Books are current' };
  const { data, error } = await db().rpc('gl_health_v1');
  if (error || !data) return { ...base, status: 'pending', summary: 'Could not read the books’ sync status.' };
  const h = data as { lastTxn?: string; daysSinceLastTransaction?: number; lastSync?: string };
  const hours = h.lastSync ? Math.round((Date.now() - Date.parse(h.lastSync)) / 3_600_000) : null;
  const rows = [
    { label: 'Latest entry', value: String(h.lastTxn ?? 'unknown') },
    { label: 'Last sync', value: hours == null ? 'unknown' : `${hours} hour${hours === 1 ? '' : 's'} ago` },
  ];
  if (hours == null || hours > 36) return { ...base, status: 'warn', rows, summary: 'The books have not synced in more than a day and a half.' };
  return { ...base, status: 'ok', rows, summary: 'The books synced within the last day and a half.' };
}

export async function getBooksHealth(): Promise<BooksResult<BooksHealth>> {
  if (!booksConfigured()) return { status: 'not_configured' };
  const run = async (fn: () => Promise<HealthCheck>, key: string, title: string): Promise<HealthCheck> => {
    // One check failing to run must not hide the others.
    try { return await fn(); } catch (e) {
      return { key, title, status: 'pending', summary: e instanceof Error ? e.message : 'The check could not run.' };
    }
  };
  const checks = await Promise.all([
    run(checkReceivables, 'ar', 'Receivables tie out'),
    run(checkPayables, 'ap', 'Payables are only wages'),
    run(checkBalanceSheet, 'bs', 'Balance sheet balances'),
    run(checkCashFlow, 'cash', 'Cash flow ties to the bank balances'),
    run(checkPayees, 'payee', 'Spending has a payee'),
    run(checkFreshness, 'fresh', 'Books are current'),
  ]);
  // Bank accounts against the bank's own statements: the ledger has no statement
  // balances to compare to yet, so say so plainly instead of showing a false green.
  checks.splice(4, 0, {
    key: 'statements', title: 'Bank accounts match the statements', status: 'pending',
    summary: 'Not connected yet. Needs each account’s statement ending balance loaded to compare with the ledger.',
  });
  return {
    status: 'ok',
    data: {
      asOf: new Date().toISOString().slice(0, 10),
      checks,
      failing: checks.filter((c) => c.status === 'fail').length,
      warning: checks.filter((c) => c.status === 'warn').length,
    },
  };
}
