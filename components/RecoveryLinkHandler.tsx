'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { consumeRecoveryLink } from '@/lib/supabase/recovery';

// A reset email can bring the person back to any page of the site (the home
// page, or the sign-in page after a redirect), not only /reset-password. This
// sits in the root layout, picks the reset link up wherever it lands and sends
// the person on to choose their new password.
export default function RecoveryLinkHandler() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // /reset-password reads the link itself.
    if (pathname === '/reset-password') return;
    consumeRecoveryLink().then((result) => {
      if (result === 'signed-in') router.replace('/reset-password');
      if (result === 'failed') router.replace('/reset-password?link=expired');
    });
    // Only on first load: a reset link arrives with the page, never later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
