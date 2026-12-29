import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { listMail, readMail } from '@/lib/integrations/googleWorkspace';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { GoogleGate } from '@/components/crm/GoogleGate';
import { ASSISTANT_NAME } from '@/lib/assistant/config';

export const dynamic = 'force-dynamic';

const QUICK = [
  { label: 'Inbox', q: 'in:inbox' },
  { label: 'Unread', q: 'in:inbox is:unread' },
  { label: 'With attachments', q: 'has:attachment newer_than:30d' },
  { label: 'Last 7 days', q: 'newer_than:7d' },
  { label: 'Sent', q: 'in:sent' },
];

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }) : '';
const who = (from: string) => from.replace(/<[^>]+>/, '').replace(/"/g, '').trim() || from;
const size = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function MailboxPage({ searchParams }: { searchParams: Promise<{ q?: string; id?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (
      <>
        <CrmHeader title="Mailbox" />
        <Empty>The mailbox is available to owners and admins.</Empty>
      </>
    );
  }
  const sp = await searchParams;
  const q = (sp.q ?? 'in:inbox').slice(0, 300);
  const [list, open] = await Promise.all([listMail({ query: q, max: 30 }), sp.id ? readMail(sp.id) : Promise.resolve(null)]);

  if (!list.ok) {
    return (
      <>
        <CrmHeader title="Mailbox" />
        <GoogleGate reason={list.reason} message={list.message} />
      </>
    );
  }
  const link = (params: Record<string, string>) => `/crm/mailbox?${new URLSearchParams(params)}`;
  const chip = (active: boolean) =>
    'rounded-full px-3 py-1.5 text-sm transition-colors ' + (active ? 'bg-tulip text-[#08131A]' : 'border border-line text-stone hover:border-tulip hover:text-ink');

  return (
    <div className="mx-auto max-w-6xl">
      <CrmHeader title="Mailbox" />
      <p className="-mt-3 mb-5 text-center text-sm text-stone">
        {list.account ?? 'Connected mailbox'} · read-only here. Nothing is sent, moved or deleted from this page.
      </p>

      <form action="/crm/mailbox" className="mx-auto mb-3 flex max-w-2xl gap-2">
        <input name="q" defaultValue={q === 'in:inbox' ? '' : q} placeholder="Search mail: a name, a subject, or from:manheim" className="min-w-0 flex-1 rounded-full border border-line bg-ivory px-5 py-2.5 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip" />
        <button className="rounded-full bg-tulip px-5 py-2.5 text-sm font-semibold text-[#08131A] hover:bg-tulip-dark">Search</button>
      </form>
      <div className="mb-5 flex flex-wrap justify-center gap-2">
        {QUICK.map((x) => <Link key={x.q} href={link({ q: x.q })} className={chip(q === x.q)}>{x.label}</Link>)}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className={'panel overflow-hidden lg:col-span-2 ' + (open ? 'hidden lg:block' : '')}>
          {list.messages.length === 0 ? (
            <p className="p-8 text-center text-sm text-stone">No mail matches.</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.messages.map((m) => (
                <li key={m.id}>
                  <Link href={link({ q, id: m.id })} className={'block px-4 py-3 transition-colors hover:bg-blush/40 ' + (sp.id === m.id ? 'bg-tulip/[0.08]' : '')}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={'truncate text-sm ' + (m.unread ? 'font-semibold text-ink' : 'text-ink')}>{who(m.from)}</span>
                      <span className="shrink-0 text-[11px] text-stone">{day(m.date)}</span>
                    </div>
                    <div className={'truncate text-sm ' + (m.unread ? 'text-ink' : 'text-stone')}>
                      {m.hasAttachment ? '📎 ' : ''}
                      {m.subject}
                    </div>
                    <div className="truncate text-xs text-stone">{m.snippet}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={'lg:col-span-3 ' + (open ? '' : 'hidden lg:block')}>
          {!open ? (
            <div className="panel p-10 text-center text-sm text-stone">Choose a message to read it here.</div>
          ) : !open.ok ? (
            <div className="panel p-8 text-center text-sm text-stone">{open.message}</div>
          ) : (
            <article className="panel p-5 sm:p-6">
              <Link href={link({ q })} className="mb-3 inline-block text-xs text-tulip hover:underline lg:hidden">Back to the list</Link>
              <h2 className="font-display text-xl">{open.message.subject}</h2>
              <div className="mt-2 space-y-0.5 text-xs text-stone">
                <div><span className="text-ink">From</span> {open.message.from}</div>
                <div><span className="text-ink">To</span> {open.message.to}</div>
                {open.message.cc && <div><span className="text-ink">Cc</span> {open.message.cc}</div>}
                <div>{day(open.message.date)} Dallas time</div>
              </div>
              {open.message.attachments.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {open.message.attachments.map((a) => (
                    <span key={a.name} className="rounded-full border border-line px-3 py-1 text-xs text-ink">📎 {a.name} · {size(a.size)}</span>
                  ))}
                </div>
              )}
              <div className="mt-4 whitespace-pre-wrap break-words border-t border-line pt-4 text-sm text-ink">
                {open.message.text || '(This message has no readable text.)'}
              </div>
              <div className="mt-5 flex flex-wrap justify-center gap-2 border-t border-line pt-4">
                <Link
                  href={`/crm/assistant?q=${encodeURIComponent(`Read the email "${open.message.subject}" from ${who(open.message.from)} (message id ${open.message.id}) and tell me what it needs from us.`)}`}
                  className="rounded-full bg-tulip px-4 py-2 text-sm font-semibold text-[#08131A] hover:bg-tulip-dark"
                >
                  Ask {ASSISTANT_NAME} about this
                </Link>
                <Link
                  href={`/crm/assistant?q=${encodeURIComponent(`Draft a reply to the email "${open.message.subject}" from ${who(open.message.from)} (message id ${open.message.id}).`)}`}
                  className="rounded-full border border-line px-4 py-2 text-sm text-ink hover:border-tulip"
                >
                  Draft a reply
                </Link>
                <a href={`https://mail.google.com/mail/u/0/#all/${open.message.threadId}`} target="_blank" rel="noreferrer" className="rounded-full border border-line px-4 py-2 text-sm text-ink hover:border-tulip">
                  Open in Gmail
                </a>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
