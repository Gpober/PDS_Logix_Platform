import { getCurrentProfile } from '@/lib/crm/data';
import { getHomeData, dallasToday } from '@/lib/crm/home';
import { createServerSupabase } from '@/lib/supabase/server';
import { HomeView } from '@/components/crm/HomeView';
import { redirect } from 'next/navigation';
import { welcomeSeen } from '@/lib/crm/setup';

export const dynamic = 'force-dynamic';

export default async function CrmHome() {
  // First visit: show the welcome and setup page once, then never force it again.
  const me = await getCurrentProfile();
  if (me?.id && !(await welcomeSeen(me.id))) redirect('/crm/welcome');

  const [profile, data, sb] = await Promise.all([Promise.resolve(me), getHomeData(), createServerSupabase()]);
  const { data: auth } = await sb.auth.getUser();
  const meta = (auth.user?.user_metadata ?? {}) as { full_name?: string; name?: string };
  // Some profiles were created with the email as the name; prefer a real one.
  const fullName = [profile?.full_name, meta.full_name, meta.name].find((n) => n && !n.includes('@')) ?? '';
  const hour = dallasToday().hour;
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';

  return <HomeView data={data} first={fullName.split(' ')[0]} greeting={greeting} isOwner={isOwner} />;
}
