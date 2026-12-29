import Link from 'next/link';
import { Empty } from './ui';

export const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
export const usd2 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
export const pct = (n: number) => `${Math.round(n * 10) / 10}%`;

export function BooksNote() {
  return (
    <Empty>
      The books aren’t connected yet. Set <code>PDS_BOOKS_SUPABASE_URL</code> / <code>PDS_BOOKS_SUPABASE_KEY</code> in the
      environment (the I AM CFO ledger for PDS), then reload.
    </Empty>
  );
}

export function Kpi({ label, value, sub, bad, href, slim }: { label: string; value: string; sub?: string; bad?: boolean; href?: string; slim?: boolean }) {
  // slim: on a phone the tile becomes one line (label left, figure right) so long
  // figures are never cut off; from tablet width up it is the usual tile.
  const body = slim ? (
    <>
      <span className="text-left sm:block sm:text-center">
        <span className="block text-[11px] uppercase tracking-wider text-stone">{label}</span>
        {sub && <span className="block text-[11px] text-stone sm:hidden">{sub}</span>}
      </span>
      <span className={'font-display text-lg tabular-nums sm:mt-1 sm:block sm:text-xl ' + (bad ? 'text-[#F87171]' : 'text-ink')}>{value}</span>
      {sub && <span className="hidden text-[11px] text-stone sm:block">{sub}</span>}
    </>
  ) : (
    <>
      <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
      <p className={'mt-1 break-words font-display text-xl tabular-nums ' + (bad ? 'text-[#B91C1C]' : 'text-ink')}>{value}</p>
      {sub && <p className="text-[11px] text-stone">{sub}</p>}
    </>
  );
  const box = 'rounded-2xl border border-line bg-white p-4 ' + (slim ? 'flex items-center justify-between gap-3 sm:block sm:text-center' : 'block text-center');
  // A number with an href opens the entries behind it.
  return href ? <Link href={href} className={box + ' transition-colors hover:border-tulip/60'}>{body}</Link> : <div className={box}>{body}</div>;
}

export function StatRow({ label, value, muted, strong, bad, indent, href }: { label: string; value: string; muted?: boolean; strong?: boolean; bad?: boolean; indent?: boolean; href?: string }) {
  const cls = 'tabular-nums ' + (bad ? 'text-[#B91C1C]' : strong ? 'font-medium text-ink' : muted ? 'text-stone' : 'text-ink');
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={(indent ? 'pl-3 ' : '') + (muted ? 'text-stone' : strong ? 'font-medium text-ink' : 'text-ink')}>{label}</span>
      {href
        ? <Link href={href} title="See the entries behind this number" className={cls + ' underline decoration-dotted underline-offset-4 hover:text-tulip'}>{value}</Link>
        : <span className={cls}>{value}</span>}
    </div>
  );
}

// Period selector (This month / Last month / Year to date) for a report tab.
export function PeriodChips({ basePath, current }: { basePath: string; current: string }) {
  const chip = (key: string, txt: string) => (
    <Link href={`${basePath}?period=${key}`}
      className={'rounded-full px-3 py-1.5 text-sm ' + (current === key ? 'bg-tulip text-ivory' : 'border border-line text-stone hover:border-ink')}>
      {txt}
    </Link>
  );
  return (
    <div className="flex items-center justify-center gap-2">
      {chip('month', 'This month')}
      {chip('last', 'Last month')}
      {chip('ytd', 'Year to date')}
    </div>
  );
}

// A section of account lines with a subtotal — used by P&L and Balance Sheet.
export function AccountSection({ title, lines, total, negate, hrefFor, totalHref }: { title: string; lines: { account: string; amount: number }[]; total: number; negate?: boolean; hrefFor?: (account: string) => string; totalHref?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wider text-stone">{title}</p>
        {totalHref
          ? <Link href={totalHref} title="See the entries behind this number" className="font-display text-lg tabular-nums text-ink underline decoration-dotted underline-offset-4 hover:text-tulip">{usd2(total)}</Link>
          : <span className="font-display text-lg tabular-nums text-ink">{usd2(total)}</span>}
      </div>
      <div className="space-y-1 border-t border-line pt-2 text-sm">
        {lines.length === 0 ? (
          <p className="text-stone">—</p>
        ) : (
          lines.map((l) =>
            hrefFor ? (
              <Link
                key={l.account}
                href={hrefFor(l.account)}
                title="See the entries behind this number"
                className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-0.5 text-stone transition-colors hover:bg-blush/60 hover:text-ink"
              >
                <span>{l.account}</span>
                <span className="tabular-nums underline decoration-dotted underline-offset-4">{usd2(negate ? -l.amount : l.amount)}</span>
              </Link>
            ) : (
              <StatRow key={l.account} label={l.account} value={usd2(negate ? -l.amount : l.amount)} muted />
            ),
          )
        )}
      </div>
    </div>
  );
}
