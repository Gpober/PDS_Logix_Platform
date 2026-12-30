import type { InvoiceCrew } from '@/lib/production/invoiceCrew';

const nf = (n: number) => n.toLocaleString('en-US');
const fd = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// The writers and photographers behind an invoice, by department, with the
// billed quantity next to what production recorded so a gap is never hidden.
export function CrewBreakdown({ crew }: { crew: InvoiceCrew }) {
  return (
    <div className="space-y-3 border-t border-line pt-3">
      <p className="text-xs text-stone">Who did the work · {crew.location} · {fd(crew.from)} – {fd(crew.to)}</p>
      {crew.groups.map((g) => {
        const gap = g.billed != null ? g.billed - g.recorded : 0;
        return (
          <div key={g.department}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-ink">{g.department}</p>
              <p className="text-xs tabular-nums text-stone">
                {g.billed != null ? `Billed ${nf(g.billed)} · ` : ''}Recorded {nf(g.recorded)}
                {g.billed != null && gap !== 0 ? <span className="ml-1 text-[#F87171]">({gap > 0 ? `${nf(gap)} not in production` : `${nf(-gap)} over billed`})</span> : null}
              </p>
            </div>
            {g.people.length === 0 ? <p className="text-xs text-stone">No production recorded for this period.</p> : (
              <ul className="mt-1 space-y-0.5">
                {g.people.map((p) => (
                  <li key={p.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-stone">{p.name}</span>
                    <span className="tabular-nums text-ink">{nf(p.units)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
