import { createServiceSupabase, serviceConfigured } from '@/lib/supabase/service';
import { createServerSupabase } from '@/lib/supabase/server';
import { listAccounts, zernioConfigured } from '@/lib/integrations/zernio';
import { booksConfigured } from '@/lib/integrations/pdsbooks';
import { googleStatus } from '@/lib/integrations/google';
import { isPlaidConfigured, plaidKeysWork } from '@/lib/integrations/plaid';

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
  minutes: number;      // roughly how long it takes
  how: string[];        // the steps, in order
  waiting?: boolean;    // not ready on our side yet: nothing for the owner to do
}

const safeFor = async <T,>(p: PromiseLike<T>, fallback: T, ms = 6000): Promise<T> =>
  Promise.race([
    Promise.resolve(p).then((v) => v, () => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);

export async function getSetupSteps(ms = 6000): Promise<SetupStep[]> {
  const safe = <T,>(p: PromiseLike<T>, fallback: T) => safeFor(p, fallback, ms);
  const sb = await createServerSupabase();
  const svc = serviceConfigured() ? createServiceSupabase() : null;
  const count = (q: PromiseLike<{ count: number | null }>) => safe(q.then((r) => r.count ?? 0), 0);

  const [banks, connectors, goals, social, books, g, bankReady] = await Promise.all([
    svc ? count(svc.from('plaid_items').select('*', { count: 'exact', head: true })) : 0,
    svc ? count(svc.from('mcp_connectors').select('*', { count: 'exact', head: true }).is('revoked_at', null)) : 0,
    count(sb.from('production_goals').select('*', { count: 'exact', head: true })),
    zernioConfigured() ? safe(listAccounts().then((a) => a.filter((x) => x.active)), []) : [],
    Promise.resolve(booksConfigured()),
    safe(googleStatus(), { configured: false, connected: false, email: null, canReadMail: false, canSendMail: false, canReadDrive: false }),
    isPlaidConfigured() ? safe(plaidKeysWork(), true) : false,
  ]);

  return [
    {
      key: 'books',
      title: 'Books',
      why: 'Profit, receivables and payables come straight from the books kept in I AM CFO.',
      done: books,
      detail: books ? 'Connected to the Pride Dealer Services books.' : 'Not reachable right now.',
      href: '/crm/financials',
      action: 'Open financial reports',
      minutes: 1,
      how: [
        'Nothing to connect: your books are already here.',
        'Open Financials and click any number to see the entries behind it.',
        'Compare this month to the packet you get from I AM CFO. They should match.',
      ],
    },
    {
      key: 'bank',
      title: 'Bank',
      why: 'Shows the real balance in the bank and anchors the cash forecast.',
      done: banks > 0,
      detail: banks > 0 ? `${banks} bank connection${banks === 1 ? '' : 's'}.` : 'No bank connected yet.',
      href: '/crm/settings',
      action: banks > 0 ? 'Manage in Settings' : 'Connect the bank',
      minutes: 3,
      waiting: banks === 0 && !bankReady,
      how: [
        'Open Settings and find Bank connections.',
        'Press Connect a bank and search for Seacoast.',
        'Sign in with the online banking username and password you use at Seacoast. The sign-in happens with the bank, and this site never sees the password.',
        'Pick the business checking accounts and press Continue.',
        'Back on Settings, the accounts appear with their balances.',
      ],
    },
    {
      key: 'google',
      title: 'Mailbox and Drive',
      why: 'Read and search the business mailbox and its Drive files here, and let Zordon work from them.',
      done: g.connected && g.canReadMail && g.canReadDrive,
      detail: !g.connected ? 'No Google account connected yet.' : g.canReadMail && g.canReadDrive ? `Connected as ${g.email ?? 'a Google account'}.` : 'Connected, but mailbox or Drive access still needs approving.',
      href: '/crm/settings',
      action: g.connected && g.canReadMail && g.canReadDrive ? 'Manage in Settings' : g.connected ? 'Reconnect Google' : 'Connect Google',
      minutes: 2,
      waiting: !g.connected && !g.configured,
      how: [
        'Open Settings and find Google: mailbox and Drive.',
        'Press Connect Google and choose nelson@pdslogix.net.',
        'If Google says it hasn’t verified this app, press Advanced, then Go to PDS Logix Admin. That screen shows because the app is private to PDS.',
        'Tick every box Google lists (mail, Drive, calendar) and press Continue.',
        'Open Mailbox in the menu. Your recent mail should be there.',
      ],
    },
    {
      key: 'social',
      title: 'Social media',
      why: 'Plan posts on a calendar, schedule them, and see how they did.',
      done: social.length > 0,
      detail: social.length > 0 ? `Connected: ${social.map((a) => a.platform).join(', ')}.` : 'No accounts connected yet.',
      href: '/crm/settings',
      action: social.length > 0 ? 'Add another account' : 'Connect accounts',
      minutes: 5,
      waiting: social.length === 0 && !zernioConfigured(),
      how: [
        'Have the logins for each PDS account handy: Facebook, Instagram, LinkedIn, TikTok, whichever you use.',
        'Open Settings and find Social media.',
        'Press Connect beside the network you want to add. It opens that network’s own sign-in page.',
        'Sign in and approve access. For Facebook and Instagram, pick the PDS business page, not your personal profile.',
        'Repeat for each network. Each one shows as connected when it is done.',
        'Open Social media in the menu to plan the first post on the calendar. Nothing posts until you schedule it.',
      ],
    },
    {
      key: 'goal',
      title: 'Monthly unit goal',
      why: 'Turns the home page into a pace tracker: units so far against the target.',
      done: goals > 0,
      detail: goals > 0 ? 'A goal is set.' : 'No goal set yet.',
      href: '/crm/production',
      action: goals > 0 ? 'Review the goal' : 'Set a goal',
      minutes: 1,
      how: [
        'Open Production.',
        'On the goal card, press Set goal, enter the number of units you want this month, and save.',
        'The home page then shows units so far against that target, and whether you are on pace.',
      ],
    },
    {
      key: 'connector',
      title: 'AI connector',
      why: 'Lets Claude work with PDS from your phone or computer, outside this site.',
      done: connectors > 0,
      detail: connectors > 0 ? `${connectors} active link${connectors === 1 ? '' : 's'}.` : 'No connector link yet.',
      href: '/crm/settings',
      action: connectors > 0 ? 'Manage connectors' : 'Create a connector',
      minutes: 3,
      how: [
        'Open Settings and find AI connectors.',
        'Type a name such as Nelson’s phone and press Create connector. Copy the link it shows: it is shown once.',
        'In Claude, open Settings, then Connectors, then Add custom connector.',
        'Paste the link, name it PDS Logix, and save.',
        'Ask Claude: what did PDS produce this week? If it answers with real numbers, it is working.',
      ],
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


// ---- Walkthrough video --------------------------------------------------------
// One link an owner saves; it plays at the top of the setup page for everyone.

const VIDEO_KEY = 'setup_video_url';

/** Turn a YouTube, Loom or Vimeo share link into its player address. Anything else is refused. */
export function videoEmbedUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '');
  const id = (v: string | null | undefined) => (v && /^[A-Za-z0-9_-]{6,40}$/.test(v) ? v : null);
  if (host === 'youtu.be') { const v = id(u.pathname.slice(1)); return v ? `https://www.youtube-nocookie.com/embed/${v}` : null; }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = id(u.searchParams.get('v') ?? (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] ?? null));
    return v ? `https://www.youtube-nocookie.com/embed/${v}` : null;
  }
  if (host === 'loom.com') { const v = id(u.pathname.match(/^\/(?:share|embed)\/([^/]+)/)?.[1]); return v ? `https://www.loom.com/embed/${v}` : null; }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') { const v = u.pathname.match(/(\d{6,12})/)?.[1]; return v ? `https://player.vimeo.com/video/${v}` : null; }
  return null;
}

export async function getSetupVideo(): Promise<string | null> {
  if (!serviceConfigured()) return null;
  const { data } = await createServiceSupabase().from('app_settings').select('value').eq('key', VIDEO_KEY).maybeSingle();
  return typeof data?.value === 'string' && data.value ? data.value : null;
}

export async function saveSetupVideo(url: string | null): Promise<void> {
  if (!serviceConfigured()) throw new Error('Settings cannot be saved right now.');
  const db = createServiceSupabase();
  if (!url) { await db.from('app_settings').delete().eq('key', VIDEO_KEY); return; }
  const { error } = await db.from('app_settings').upsert({ key: VIDEO_KEY, value: url, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}
