import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { createServerSupabase } from '@/lib/supabase/server';
import { listAccounts, zernioConfigured } from '@/lib/integrations/zernio';
import { iamcfoConfigured, iamcfoConnected } from '@/lib/integrations/iamcfo';
import { googleStatus } from '@/lib/integrations/google';

// The setup checklist: what is connected and what is still to do. Every check
// reads the real thing, so a step ticks itself when the work is done.

export interface SetupStep {
  key: string;
  title: string;
  why: string;
  done: boolean;
  detail: string;
  href: string;
  action: string;
}

const safe = async <T,>(p: PromiseLike<T>, fallback: T, ms = 6000): Promise<T> =>
  Promise.race([
    Promise.resolve(p).then((v) => v, () => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);

export async function getSetupSteps(): Promise<SetupStep[]> {
  const sb = await createServerSupabase();
  const svc = serviceConfigured() ? createServiceSupabase() : null;
  const count = (q: PromiseLike<{ count: number | null }>) => safe(q.then((r) => r.count ?? 0), 0);

  const [banks, connectors, goals, social, books, g] = await Promise.all([
    svc ? count(svc.from('plaid_items').select('*', { count: 'exact', head: true })) : 0,
    svc ? count(svc.from('mcp_connectors').select('*', { count: 'exact', head: true }).is('revoked_at', null)) : 0,
    count(sb.from('production_goals').select('*', { count: 'exact', head: true })),
    zernioConfigured() ? safe(listAccounts().then((a) => a.filter((x) => x.active)), []) : [],
    iamcfoConfigured() ? safe(iamcfoConnected(), false) : false,
    safe(googleStatus(), { configured: false, connected: false, email: null, canReadMail: false, canSendMail: false, canReadDrive: false }),
  ]);

  return [
    {
      key: 'books',
      title: 'Books',
      why: 'Profit, receivables and payables come from the QuickBooks ledger through I AM CFO.',
      done: books,
      detail: books ? 'Connected to the Pride Dealer Services books.' : 'Not reachable right now.',
      href: '/crm/financials',
      action: 'Open financial reports',
    },
    {
      key: 'bank',
      title: 'Bank',
      why: 'Shows the real balance in the bank and anchors the cash forecast.',
      done: banks > 0,
      detail: banks > 0 ? `${banks} bank connection${banks === 1 ? '' : 's'}.` : 'No bank connected yet.',
      href: '/crm/settings',
      action: banks > 0 ? 'Manage in Settings' : 'Connect the bank',
    },
    {
      key: 'google',
      title: 'Mailbox and Drive',
      why: 'Read and search the business mailbox and its Drive files here, and let Zordon work from them.',
      done: g.connected && g.canReadMail && g.canReadDrive,
      detail: !g.connected ? 'No Google account connected yet.' : g.canReadMail && g.canReadDrive ? `Connected as ${g.email ?? 'a Google account'}.` : 'Connected, but mailbox or Drive access still needs approving.',
      href: '/crm/settings',
      action: g.connected && g.canReadMail && g.canReadDrive ? 'Manage in Settings' : g.connected ? 'Reconnect Google' : 'Connect Google',
    },
    {
      key: 'social',
      title: 'Social media',
      why: 'Plan posts on a calendar, schedule them, and see how they did.',
      done: social.length > 0,
      detail: social.length > 0 ? `Connected: ${social.map((a) => a.platform).join(', ')}.` : 'No accounts connected yet.',
      href: '/crm/settings',
      action: social.length > 0 ? 'Add another account' : 'Connect accounts',
    },
    {
      key: 'goal',
      title: 'Monthly unit goal',
      why: 'Turns the home page into a pace tracker: units so far against the target.',
      done: goals > 0,
      detail: goals > 0 ? 'A goal is set.' : 'No goal set yet.',
      href: '/crm/production',
      action: goals > 0 ? 'Review the goal' : 'Set a goal',
    },
    {
      key: 'connector',
      title: 'AI connector',
      why: 'Lets Claude work with PDS from your phone or computer, outside this site.',
      done: connectors > 0,
      detail: connectors > 0 ? `${connectors} active link${connectors === 1 ? '' : 's'}.` : 'No connector link yet.',
      href: '/crm/settings',
      action: connectors > 0 ? 'Manage links' : 'Create a link',
    },
  ];
}

const seenKey = (userId: string) => `welcome_seen:${userId}`;

export async function welcomeSeen(userId: string): Promise<boolean> {
  if (!serviceConfigured()) return true; // cannot record it, so never trap anyone on the page
  const { data, error } = await createServiceSupabase().from('app_settings').select('key').eq('key', seenKey(userId)).maybeSingle();
  return error ? true : Boolean(data);
}

export async function markWelcomeSeen(userId: string): Promise<void> {
  if (!serviceConfigured()) return;
  await createServiceSupabase().from('app_settings').upsert({ key: seenKey(userId), value: new Date().toISOString() }, { onConflict: 'key' });
}
