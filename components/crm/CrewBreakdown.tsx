import type { InvoiceCrew } from '@/lib/production/invoiceCrew';

const nf = (n: number) => n.toLocaleString('en-US');
const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const fd = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// What the invoice bills, by person: quantity x rate = amount for each writer
// and photographer, adding up to the invoice's own department lines.
export function CrewBreakdown({ crew }: { crew: InvoiceCrew }) {
  const groups = crew.groups.filter((g) => g.shares.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="space-y-4 border-t border-line pt-3">
      <p className="text-xs text-stone">Billed by person · {crew.location} · {fd(crew.from)} – {fd(crew.to)}</p>
      {groups.map((g) => (
        <div key={g.department}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm text-ink">{g.department}</p>
            <p className="text-sm tabular-nums text-ink">{g.billedAmount != null ? money(g.billedAmount) : ''}</p>
          </div>
          <ul className="mt-1 space-y-0.5">
            {g.shares.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-stone">{p.name}</span>
                <span className="tabular-nums text-ink">
                  <span className="text-stone">{nf(p.qty)} × {money(p.rate)} = </span>{money(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
