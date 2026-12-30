import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { createServerSupabase } from '@/lib/supabase/server';
import { getSetupSteps, getSetupVideo, markWelcomeSeen, videoEmbedUrl } from '@/lib/crm/setup';
import { setSetupVideo } from '@/lib/crm/setupActions';
import { ASSISTANT_NAME } from '@/lib/assistant/config';

export const dynamic = 'force-dynamic';

const TOUR = [
  { href: '/crm', title: 'Home', text: 'Units, cash, who owes you and this morning’s check, on one page.' },
  { href: '/crm/production', title: 'Production', text: 'Every unit logged, by person, location, service and day.' },
  { href: '/crm/pay', title: 'Payroll', text: 'Everyone paid on each pay date: hours, units, and each day behind them.' },
  { href: '/crm/financials', title: 'Financials', text: 'Profit and loss, balance sheet, receivables, payables and cash flow.' },
  { href: '/crm/recruiting', title: 'Recruiting', text: 'Candidates, the stage each one is at, and your notes.' },
  { href: '/crm/mailbox', title: 'Mailbox and Documents', text: 'The business mailbox and its Drive files, searchable in one place.' },
  { href: '/crm/social', title: 'Social media', text: 'A posting calendar, scheduling and results.' },
];

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ video?: string }> }) {
  const videoNote = (await searchParams).video;
  const profile = await getCurrentProfile();
  const sb = await createServerSupabase();
  const { data: auth } = await sb.auth.getUser();
  const meta = (auth.user?.user_metadata ?? {}) as { full_name?: string; name?: string };
  const first = ([profile?.full_name, meta.full_name, meta.name].find((n) => n && !n.includes('@')) ?? '').split(' ')[0];
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';

  if (profile?.id) await markWelcomeSeen(profile.id);
  const steps = isOwner ? await getSetupSteps() : [];
  const done = steps.filter((s) => s.done).length;
  const todo = steps.filter((s) => !s.done && !s.waiting);
  const minutesLeft = todo.reduce((t, s) => t + s.minutes, 0);
  const videoUrl = await getSetupVideo();
  const embed = videoEmbedUrl(videoUrl);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="panel panel-glow px-5 py-10 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pride-crest-white.png" alt="Pride Dealer Services" className="mx-auto h-20 w-auto" />
        <h1 className="mt-4 font-display text-3xl sm:text-4xl">Welcome to PDS{first ? `, ${first}` : ''}</h1>
        <p className="mt-1 text-sm font-medium text-tulip">Powered by I AM CFO</p>
        <p className="mx-auto mt-2 max-w-xl text-sm text-stone">
          This is where Pride Dealer Services runs: operations, people and pay, the books, recruiting and marketing in
          one place. Your numbers are already here. A few connections make it complete, and each takes a few minutes.
        </p>
      </header>

      {(embed || isOwner) && (
        <section id="video" className="panel p-5 text-center sm:p-6">
          <h2 className="font-display text-xl">Watch the walkthrough</h2>
          {embed ? (
            <>
              <p className="mt-1 text-sm text-stone">A short video showing each connection below, start to finish.</p>
              <div className="mx-auto mt-4 aspect-video max-w-2xl overflow-hidden rounded-xl border border-line">
                <iframe src={embed} title="Setup walkthrough" className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
              </div>
            </>
          ) : (
            <p className="mx-auto mt-1 max-w-xl text-sm text-stone">No video has been added yet. The written steps under each item below cover everything.</p>
          )}
          {isOwner && (
            <details className="mx-auto mt-4 max-w-xl">
              <summary className="cursor-pointer text-sm text-tulip hover:underline">{embed ? 'Change the video' : 'Add a video'}</summary>
              <form action={setSetupVideo} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <label htmlFor="video-url" className="sr-only">Video link</label>
                <input id="video-url" name="url" type="url" defaultValue={videoUrl ?? ''} placeholder="Paste a Loom, YouTube or Vimeo link" className="min-w-0 flex-1 rounded-full border border-line bg-transparent px-4 py-2 text-sm text-ink placeholder:text-stone focus:border-tulip focus:outline-none" />
                <button type="submit" className="rounded-full bg-tulip px-5 py-2 text-sm font-semibold text-[#08131A] hover:bg-tulip-dark">Save video</button>
              </form>
              <p className="mt-2 text-xs text-stone">Leave the box empty and save to remove the video.</p>
            </details>
          )}
          {videoNote === 'bad' && <p role="alert" className="mt-3 text-sm text-[#F87171]">That link wasn’t recognized. Paste the share link from Loom, YouTube or Vimeo.</p>}
          {videoNote === 'saved' && <p role="status" className="mt-3 text-sm text-[#34D399]">Video saved.</p>}
        </section>
      )}

      {isOwner && (
        <section className="panel p-5 sm:p-6">
          <div className="text-center">
            <h2 className="font-display text-xl">Your to-do list</h2>
            <p className="mt-1 text-sm text-stone">
              {done === steps.length ? 'Everything is connected.' : todo.length === 0 ? `${done} of ${steps.length} done. The rest is waiting on I AM CFO.` : `${done} of ${steps.length} done. About ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'} left.`}
            </p>
            <div className="mx-auto mt-3 h-2 max-w-sm overflow-hidden rounded-full bg-blush">
              <div className="h-full rounded-full bg-tulip" style={{ width: `${Math.max(4, (done / Math.max(1, steps.length)) * 100)}%` }} />
            </div>
          </div>

          <ol className="mt-6 space-y-3">
            {steps.map((s) => (
              <li key={s.key} className="rounded-xl border border-line p-4">
                <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
                  <span
                    aria-hidden
                    className={
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ' +
                      (s.done ? 'bg-[#34D399]/20 text-[#34D399]' : 'border border-line text-stone')
                    }
                  >
                    {s.done ? '✓' : ''}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-base text-ink">
                      {s.title}
                      <span className="sr-only">{s.done ? ' (done)' : ' (not done)'}</span>
                      {!s.done && !s.waiting ? <span className="ml-2 text-xs font-normal text-stone">about {s.minutes} min</span> : null}
                    </div>
                    <p className="text-sm text-stone">{s.why}</p>
                    <p className={'mt-0.5 text-xs ' + (s.done ? 'text-[#34D399]' : 'text-stone')}>{s.waiting ? 'I AM CFO is switching this on. Nothing for you to do yet.' : s.detail}</p>
                  </div>
                  {s.waiting ? (
                    <span className="shrink-0 rounded-full border border-line px-4 py-2 text-sm text-stone">Waiting on I AM CFO</span>
                  ) : (
                    <Link
                      href={s.href}
                      className={
                        'shrink-0 rounded-full px-4 py-2 text-sm transition-colors ' +
                        (s.done ? 'border border-line text-ink hover:border-tulip' : 'bg-tulip font-semibold text-[#08131A] hover:bg-tulip-dark')
                      }
                    >
                      {s.action}
                    </Link>
                  )}
                </div>
                <details className="mt-3 border-t border-line pt-3" open={!s.done && !s.waiting && s.key === todo[0]?.key}>
                  <summary className="cursor-pointer text-center text-sm text-tulip hover:underline">How to do this</summary>
                  <ol className="mx-auto mt-3 max-w-xl list-decimal space-y-1.5 pl-6 text-left text-sm text-ink marker:text-stone">
                    {s.how.map((h, i) => <li key={i}>{h}</li>)}
                  </ol>
                </details>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-center text-xs text-stone">Each item ticks itself off once the connection is working. Stuck on one? Ask {ASSISTANT_NAME}, or email gpober@iamcfo.com.</p>
        </section>
      )}

      {isOwner && (
        <section className="panel p-5 text-center sm:p-6">
          <h2 className="font-display text-xl">Meet {ASSISTANT_NAME}</h2>
          <p className="mx-auto mt-1 max-w-xl text-sm text-stone">
            {ASSISTANT_NAME} is the assistant built into this site. Ask it anything about the business in plain words. It
            answers from live PDS data, and anything that changes a record waits for your Confirm.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {['Brief me: units, cash, payroll, and anything slipping.', 'Who owes us money, and how late is it?', 'Plan three social posts for next week.'].map((q) => (
              <Link key={q} href={`/crm/assistant?q=${encodeURIComponent(q)}`} className="rounded-full border border-line px-4 py-2 text-sm text-ink transition-colors hover:border-tulip">
                {q}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="panel p-5 sm:p-6">
        <h2 className="text-center font-display text-xl">Where things are</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TOUR.map((t) => (
            <Link key={t.href} href={t.href} className="rounded-xl border border-line p-4 text-center transition-colors hover:border-tulip/60">
              <div className="font-display text-base text-ink">{t.title}</div>
              <p className="mt-1 text-xs text-stone">{t.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <div className="text-center">
        <Link href="/crm" className="rounded-full bg-tulip px-6 py-3 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark">
          Go to the home page
        </Link>
        <p className="mt-3 text-xs text-stone">You can come back to this page any time from Settings.</p>
      </div>
    </div>
  );
}
