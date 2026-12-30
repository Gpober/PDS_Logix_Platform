import Link from 'next/link';

export const n0 = (n: number) => n.toLocaleString('en-US');
export const h1 = (n: number) => n0(Math.round(n * 10) / 10);
export const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export type StatProps = {
  photos: number; retakes: number; crs: number; hours: number; perHour: number | null;
  rate?: string | null;
  /** What they earn the company (Manheim's rate x units), their pay, and the net. */
  revenue?: number; pay?: number | null; net?: number | null;
};

/** Only what happened, in one quiet line: no dashes for the zeros. */
export function detail({ photos, retakes, crs, hours, perHour, rate }: StatProps): string {
  return [
    photos ? `${n0(photos)} photos` : '',
    retakes ? `${n0(retakes)} retakes` : '',
    crs ? `${n0(crs)} CRs` : '',
    hours ? `${h1(hours)} hrs` : '',
    perHour ? `${perHour} per hr` : '',
    rate ?? '',
  ].filter(Boolean).join(' · ');
}

/** Earned, Pay and Net side by side: the three numbers this page is for. */
export function Money({ revenue, pay, net, bold }: { revenue?: number; pay?: number | null; net?: number | null; bold?: boolean }) {
  const cell = (label: string, value: number | null | undefined, tone = '') => (
    <div className="min-w-[4.5rem] text-center">
      <div className="text-[10px] uppercase tracking-wider text-stone">{label}</div>
      <div className={'tabular-nums ' + (bold ? 'font-semibold ' : '') + tone}>{value == null || (value === 0 && label !== 'Net') ? '—' : usd(value)}</div>
    </div>
  );
  return (
    <div className="flex shrink-0 gap-3 text-sm">
      {cell('Earned', revenue)}
      {cell('Pay', pay)}
      {cell('Net', net, net != null && net < 0 ? 'text-red-600' : 'text-ink')}
    </div>
  );
}

/** A line with the name on the left, the money on the right and the details underneath. Totals are the same, tinted. */
export function Row({ title, sub, stats, total, href }: { title: string; sub?: string; stats: StatProps; total?: boolean; href?: string }) {
  const d = detail(stats);
  const name = (
    <span className={'min-w-0 truncate ' + (total ? 'font-semibold text-ink' : 'font-medium text-ink')}>
      {title}{sub && <span className="ml-2 text-xs font-normal text-stone">{sub}</span>}
    </span>
  );
  return (
    <div className={total ? '-mx-4 border-t border-line bg-ivory px-4 py-3 sm:-mx-5 sm:px-5' : 'border-t border-line py-3 first:border-t-0'}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="min-w-0">
          {href ? <Link href={href} className="inline-flex max-w-full items-center gap-1 underline-offset-2 hover:underline">{name}<span className="text-stone" aria-hidden>›</span></Link> : <div className="flex">{name}</div>}
          {d && <div className="mt-0.5 text-xs leading-5 text-stone">{d}</div>}
        </div>
        <Money revenue={stats.revenue} pay={stats.pay} net={stats.net} bold={total} />
      </div>
    </div>
  );
}
