/** One person's share of a billed department: quantity x rate = amount, shares add up to the invoice lines. */
export interface BilledShare { name: string; qty: number; rate: number; amount: number }

/** Split `total` into whole parts in proportion to `weights` (largest remainder), so the parts add up exactly. */
export function splitWhole(total: number, weights: number[]): number[] {
  const sum = weights.reduce((t, w) => t + w, 0);
  if (!weights.length) return [];
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((t, n) => t + n, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++;
  return out;
}

/**
 * Each billed invoice line, shared among the people who produced that work in
 * proportion to their recorded units. Quantities and cents are split exactly, so
 * the people add up to the invoice's own line quantities and amounts.
 */
export function billedShares(
  lines: { qty: number; rate: number; amount: number }[],
  people: { name: string; units: number }[],
): BilledShare[] {
  const acc = new Map<string, { qty: number; cents: number }>();
  const who = people.length ? people : [{ name: 'Not assigned in production', units: 1 }];
  for (const l of lines) {
    const qty = Math.round(l.qty);
    const qtys = splitWhole(qty, who.map((p) => p.units));
    const cents = splitWhole(Math.round(l.amount * 100), qtys.map((q) => q));
    who.forEach((p, i) => {
      const a = acc.get(p.name) ?? { qty: 0, cents: 0 };
      a.qty += qtys[i]; a.cents += cents[i];
      acc.set(p.name, a);
    });
  }
  return [...acc]
    .filter(([, a]) => a.qty > 0 || a.cents > 0)
    .map(([name, a]) => ({ name, qty: a.qty, amount: a.cents / 100, rate: a.qty ? Math.round((a.cents / a.qty)) / 100 : 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

