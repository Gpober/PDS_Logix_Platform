/**
 * The equity section of the balance sheet as three lines: Retained Earnings,
 * the owner's capital account and this year's net income.
 *
 * The ledger has earnings from earlier years that have not been closed into
 * Retained Earnings (no closing entry has been posted). Retained Earnings is,
 * by definition, those earnings plus what was booked to the account, so for
 * DISPLAY the unclosed prior-year earnings are folded into the Retained
 * Earnings line instead of being shown as a fourth line. Totals do not change,
 * and nothing is written to the books: posting the closing entry is a separate
 * decision.
 */
export interface EquityLine { account: string; amount: number }

const round2 = (n: number) => Math.round(n * 100) / 100;
const isRetained = (account: string) => /retained\s+earnings/i.test(account);

export interface EquityDisplay {
  lines: Array<EquityLine & { folded?: { booked: number; unclosed: number } }>;
}

export function equityForDisplay(equity: readonly EquityLine[], priorYearsIncome: number): EquityDisplay {
  const prior = round2(priorYearsIncome || 0);
  const lines: EquityDisplay['lines'] = equity.map((l) => ({ ...l }));
  if (prior === 0) return { lines };
  const i = lines.findIndex((l) => isRetained(l.account));
  if (i >= 0) {
    lines[i] = { account: lines[i].account, amount: round2(lines[i].amount + prior), folded: { booked: lines[i].amount, unclosed: prior } };
  } else {
    // No Retained Earnings account on the ledger yet: show the line anyway, first.
    lines.unshift({ account: 'Retained Earnings', amount: prior, folded: { booked: 0, unclosed: prior } });
  }
  return { lines };
}
