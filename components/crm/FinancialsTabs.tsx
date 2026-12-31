'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  { href: '/crm/financials', label: 'Overview', exact: true },
  { href: '/crm/financials/pnl', label: 'P&L' },
  { href: '/crm/financials/balance-sheet', label: 'Balance Sheet' },
  { href: '/crm/financials/ar', label: 'A/R' },
  { href: '/crm/financials/ap', label: 'A/P' },
  { href: '/crm/financials/cash-flow', label: 'Cash Flow' },
  { href: '/crm/financials/health', label: 'Books Health' },
];

export function FinancialsTabs() {
  const pathname = usePathname();
  return (
    <div className="-mt-2 grid grid-cols-3 gap-1.5 sm:flex sm:gap-1 sm:overflow-x-auto sm:border-b sm:border-line sm:pb-px">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={
              'whitespace-nowrap rounded-full border px-2 py-2.5 text-center text-sm transition-colors sm:shrink-0 sm:rounded-none sm:border-0 sm:border-b-2 sm:px-3 sm:py-2 ' +
              (active ? 'border-tulip bg-tulip/15 font-medium text-ink sm:bg-transparent' : 'border-line text-stone hover:text-ink sm:border-transparent')
            }
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
