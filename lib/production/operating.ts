// Operating view of PDS, built the way the books are built.
//
// The general ledger is the record: every invoice posts one income line per
// person (memo = who, class = department, customer = location) and every
// payroll accrual posts one cost line per person the same way. So revenue,
// labor and cash tie to the same lines, and production (what Connecteam says
// was done) is the check on top.
//
// Pure functions only, so the arithmetic can be tested without the network.

import { canonicalPerson } from './personName.ts';

export interface GlLine {
  date: string;
  account: string;
  customer: string | null;
  memo: string | null;
  klass: string | null;
  debit: number;
  credit: number;
}

export interface ProdRow { location: string; staff_name: string | null; service_type: string | null }

export type Department = 'Condition Reports' | 'Photography' | 'Detail' | 'Other';

/** What PDS bills per unit. The rate card is the contract, not something the books store per line. */
export const RATE_CARD: { location: RegExp; department: Department; rate: number }[] = [
  { location: /manheim atlanta/i, department: 'Condition Reports', rate: 21 },
  { location: /manheim/i, department: 'Condition Reports', rate: 19.5 },
  { location: /manheim/i, department: 'Photography', rate: 5 },
];

/**
 * A "15+3" photo package bills as two photo units. That is what November's
 * Dallas invoice (5951) ties to, to within one unit; it is an inference from the
 * numbers, so it is a named constant here and shown on the page as an assumption.
 */
export const PHOTO_15_3_WEIGHT = 2;

export const rateFor = (location: string, department: Department): number | null =>
  RATE_CARD.find((r) => r.department === department && r.location.test(location))?.rate ?? null;

export function departmentOfClass(klass: string | null, account: string): Department {
  const k = `${klass ?? ''} ${account}`.toLowerCase();
  if (k.includes('condition')) return 'Condition Reports';
  if (k.includes('photo')) return 'Photography';
  if (k.includes('detail')) return 'Detail';
  return 'Other';
}

/** "Cox Automotive Corporate Services, LLC:Manheim Dallas" -> "Manheim Dallas". */
export const locationOfCustomer = (customer: string | null): string => {
  const c = (customer ?? '').trim();
  if (!c) return '(no customer)';
  return c.includes(':') ? c.slice(c.lastIndexOf(':') + 1).trim() : c;
};

type ServiceKind = { department: Department; weight: number } | 'retake' | null;
export function serviceKind(service: string | null): ServiceKind {
  const s = (service ?? '').toLowerCase();
  if (s.startsWith('retake')) return 'retake';
  if (s.startsWith('condition report')) return { department: 'Condition Reports', weight: 1 };
  if (s.includes('15+3')) return { department: 'Photography', weight: PHOTO_15_3_WEIGHT };
  if (s.includes('photo')) return { department: 'Photography', weight: 1 };
  return null; // audits and anything else are not billed on these invoices
}

export interface PersonRow {
  name: string;
  matched: boolean;
  billed: number;        // dollars on invoice lines
  billedUnits: number | null; // billed / rate, when the rate card knows it
  recorded: number;      // billable-equivalent units in production
  labor: number;         // dollars of pay accrued in the books
  retakes: number;
}

export interface DepartmentRow {
  department: Department;
  billed: number;
  billedUnits: number | null;
  recorded: number;
  labor: number;
  rate: number | null;
  /** recorded - billed units, in billable units; positive = work recorded that was not billed. */
  gapUnits: number | null;
  gapDollars: number | null;
  people: PersonRow[];
}

export interface LocationRow {
  location: string;
  revenue: number;
  labor: number;
  margin: number;
  marginPct: number | null;
  retakes: number;
  /** What the retakes would bill at the photo rate, if they were billable. Information only. */
  retakeValueIfBilled: number | null;
  departments: DepartmentRow[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const isLump = (memo: string | null) => /^(lump moved|accrue)/i.test((memo ?? '').trim());

export function buildOperating(input: { revenue: GlLine[]; labor: GlLine[]; production: ProdRow[] }): LocationRow[] {
  const roster = [...new Set(input.production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const people = (acc: Map<string, PersonRow>, label: string | null): PersonRow => {
    const lump = isLump(label);
    const c = lump ? { name: '(unallocated accrual)', matched: false } : canonicalPerson(label, roster);
    let row = acc.get(c.name);
    if (!row) { row = { name: c.name, matched: c.matched, billed: 0, billedUnits: null, recorded: 0, labor: 0, retakes: 0 }; acc.set(c.name, row); }
    return row;
  };

  type Bucket = { people: Map<string, PersonRow>; retakes: number };
  const grid = new Map<string, Map<Department, Bucket>>();
  const bucket = (location: string, department: Department): Bucket => {
    let byDept = grid.get(location);
    if (!byDept) { byDept = new Map(); grid.set(location, byDept); }
    let b = byDept.get(department);
    if (!b) { b = { people: new Map(), retakes: 0 }; byDept.set(department, b); }
    return b;
  };

  for (const l of input.revenue) {
    const amount = r2(l.credit - l.debit);
    if (amount === 0) continue;
    const loc = locationOfCustomer(l.customer);
    const dept = departmentOfClass(l.klass, l.account);
    people(bucket(loc, dept).people, l.memo).billed += amount;
  }
  for (const l of input.labor) {
    const amount = r2(l.debit - l.credit);
    if (amount === 0) continue;
    const loc = locationOfCustomer(l.customer);
    const dept = departmentOfClass(l.klass, l.account);
    people(bucket(loc, dept).people, l.memo).labor += amount;
  }
  for (const p of input.production) {
    const kind = serviceKind(p.service_type);
    if (!kind) continue;
    const loc = p.location;
    if (kind === 'retake') {
      const b = bucket(loc, 'Photography');
      b.retakes += 1;
      people(b.people, p.staff_name).retakes += 1;
      continue;
    }
    people(bucket(loc, kind.department).people, p.staff_name).recorded += kind.weight;
  }

  const out: LocationRow[] = [];
  for (const [location, byDept] of grid) {
    const departments: DepartmentRow[] = [];
    for (const [department, b] of byDept) {
      const rate = rateFor(location, department);
      const rows = [...b.people.values()].map((p) => ({
        ...p,
        billed: r2(p.billed),
        labor: r2(p.labor),
        billedUnits: rate ? Math.round(p.billed / rate) : null,
      }));
      rows.sort((a, c) => c.billed - a.billed || c.labor - a.labor || a.name.localeCompare(c.name));
      const billed = r2(rows.reduce((t, p) => t + p.billed, 0));
      const recorded = rows.reduce((t, p) => t + p.recorded, 0);
      const billedUnits = rate ? Math.round(billed / rate) : null;
      departments.push({
        department,
        billed,
        billedUnits,
        recorded,
        labor: r2(rows.reduce((t, p) => t + p.labor, 0)),
        rate,
        gapUnits: billedUnits == null || recorded === 0 ? null : recorded - billedUnits,
        gapDollars: billedUnits == null || recorded === 0 || !rate ? null : r2((recorded - billedUnits) * rate),
        people: rows,
      });
    }
    departments.sort((a, c) => c.billed - a.billed || a.department.localeCompare(c.department));
    const revenue = r2(departments.reduce((t, d) => t + d.billed, 0));
    const labor = r2(departments.reduce((t, d) => t + d.labor, 0));
    const retakes = [...byDept.values()].reduce((t, b) => t + b.retakes, 0);
    const photoRate = rateFor(location, 'Photography');
    out.push({
      location,
      revenue,
      labor,
      margin: r2(revenue - labor),
      marginPct: revenue > 0 ? Math.round(((revenue - labor) / revenue) * 1000) / 10 : null,
      retakes,
      retakeValueIfBilled: photoRate ? r2(retakes * photoRate) : null,
      departments,
    });
  }
  return out.filter((l) => l.revenue !== 0 || l.labor !== 0).sort((a, c) => c.revenue - a.revenue);
}


// ---- What each person is payable ---------------------------------------------
// Piecework pays the LOWER of what Connecteam recorded and what Manheim's own
// count billed. Payroll runs a few days before Manheim's count is in, so a half
// that is not billed yet is paid on Connecteam alone (provisional) and settled
// once its invoice lines exist. Provisional pay is the recorded number and the
// settled number can only be lower, so a settle-up is only ever a deduction.

export interface PayableRow {
  name: string;
  matched: boolean;
  recorded: number;      // Connecteam units in the half
  billed: number | null; // Manheim's count credited to this person; null until the half is billed
  payable: number;       // lower of the two once settled, else recorded
  settleUp: number;      // units paid provisionally that Manheim did not count (never negative)
  settled: boolean;
}

/**
 * `billedUnits` is null when the half has no invoice lines yet. A person with no
 * billed line in a half that is billed counts as zero for Manheim.
 */
export function payableUnits(
  recordedByPerson: Map<string, number>,
  billedByPerson: Map<string, number> | null,
  roster: string[],
): PayableRow[] {
  const names = new Set<string>([...recordedByPerson.keys(), ...(billedByPerson?.keys() ?? [])]);
  const out: PayableRow[] = [];
  for (const name of names) {
    const recorded = recordedByPerson.get(name) ?? 0;
    const billed = billedByPerson ? (billedByPerson.get(name) ?? 0) : null;
    const settled = billedByPerson != null;
    const payable = settled ? Math.min(recorded, billed ?? 0) : recorded;
    out.push({ name, matched: roster.includes(name), recorded, billed, payable, settleUp: settled ? recorded - payable : 0, settled });
  }
  return out.filter((r) => r.recorded > 0 || (r.billed ?? 0) > 0).sort((a, b) => b.settleUp - a.settleUp || b.recorded - a.recorded || a.name.localeCompare(b.name));
}

/** Condition-report units per person from the books' invoice lines, and per person from production. */
export function crUnitsForHalf(input: { revenue: GlLine[]; production: ProdRow[]; location: string }): { recorded: Map<string, number>; billed: Map<string, number> | null; roster: string[] } {
  const roster = [...new Set(input.production.map((p) => (p.staff_name ?? '').trim()).filter(Boolean))];
  const rate = rateFor(input.location, 'Condition Reports');
  const recorded = new Map<string, number>();
  for (const p of input.production) {
    if (p.location !== input.location) continue;
    const kind = serviceKind(p.service_type);
    if (!kind || kind === 'retake' || kind.department !== 'Condition Reports') continue;
    const name = canonicalPerson(p.staff_name, roster).name;
    recorded.set(name, (recorded.get(name) ?? 0) + 1);
  }
  const lines = input.revenue.filter((l) => locationOfCustomer(l.customer) === input.location && departmentOfClass(l.klass, l.account) === 'Condition Reports');
  if (!lines.length || !rate) return { recorded, billed: null, roster };
  const billed = new Map<string, number>();
  for (const l of lines) {
    const amount = r2(l.credit - l.debit);
    const name = canonicalPerson(l.memo, roster).name;
    billed.set(name, (billed.get(name) ?? 0) + Math.round(amount / rate));
  }
  return { recorded, billed, roster };
}
