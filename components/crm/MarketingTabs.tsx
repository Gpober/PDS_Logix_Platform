'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// The same tab row as Financials: Overview first, then the pages under it.
const tabs = [
  { href: '/crm/marketing', label: 'Overview' },
  { href: '/crm/social', label: 'Post and schedule' },
];

export function MarketingTabs() {
  const pathname = usePathname();
  return (
    <div className="-mt-2 grid grid-cols-2 gap-1.5 sm:flex sm:gap-1 sm:overflow-x-auto sm:border-b sm:border-line sm:pb-px">
      {tabs.map((t) => {
        const active = pathname.startsWith(t.href);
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
