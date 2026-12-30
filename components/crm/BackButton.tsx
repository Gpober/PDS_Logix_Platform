'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

// One back control, in the same place on every detail page: top left, big
// enough to hit with a thumb. With an href it goes to that page; without one it
// goes to wherever you came from.
const look =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-tulip hover:text-tulip';

export function BackButton({ href, label = 'Back' }: { href?: string; label?: string }) {
  const router = useRouter();
  const body = (
    <>
      <span aria-hidden className="text-base leading-none">‹</span>
      {label}
    </>
  );
  return (
    <div className="mb-4">
      {href ? (
        <Link href={href} className={look}>{body}</Link>
      ) : (
        <button type="button" onClick={() => router.back()} className={look}>{body}</button>
      )}
    </div>
  );
}
