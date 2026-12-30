import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/crm/data';
import type { Metadata } from 'next';
import { Entry } from '@/components/crm/Entry';

export const dynamic = 'force-dynamic';

// Internal site: keep it out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Signed in, go to work. Signed out, a plain front door that says this is the
// PDS staff site and where to sign in. Nothing promotional.
export default async function Home() {
  const profile = await getCurrentProfile();
  if (profile) redirect('/crm');
  return <Entry />;
}
