import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { listCandidates, STAGES, STAGE_LABELS, type Stage } from '@/lib/crm/recruiting';
import { addCandidate } from '@/lib/crm/recruitingActions';
import { CrmHeader, Empty, Table, Th, Td } from '@/components/crm/ui';
import { NotesBox, StageSelect } from '@/components/crm/CandidateControls';

export const dynamic = 'force-dynamic';

const FIT_NOTE: Record<string, string> = {
  A: 'Closest match',
  B: 'Related experience',
  C: 'Adjacent experience',
};

export default async function RecruitingPage({ searchParams }: { searchParams: Promise<{ stage?: string; fit?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (
      <>
        <CrmHeader title="Recruiting" />
        <Empty>Recruiting is available to owners and admins.</Empty>
      </>
    );
  }

  const sp = await searchParams;
  const { ready, rows } = await listCandidates();
  if (!ready) {
    return (
      <>
        <CrmHeader title="Recruiting" />
        <Empty>The recruiting list hasn’t been set up in the database yet.</Empty>
      </>
    );
  }

  const stage = STAGES.includes(sp.stage as Stage) ? (sp.stage as Stage) : null;
  const fit = sp.fit === 'A' || sp.fit === 'B' || sp.fit === 'C' ? sp.fit : null;
  const count = (s: Stage) => rows.filter((r) => r.stage === s).length;
  const shown = rows.filter((r) => (!stage || r.stage === stage) && (!fit || r.fit === fit));
  const href = (next: { stage?: string | null; fit?: string | null }) => {
    const q = new URLSearchParams();
    const s = next.stage === undefined ? stage : next.stage;
    const f = next.fit === undefined ? fit : next.fit;
    if (s) q.set('stage', s);
    if (f) q.set('fit', f);
    const qs = q.toString();
    return qs ? `/crm/recruiting?${qs}` : '/crm/recruiting';
  };
  const chip = (active: boolean) =>
    'rounded-full px-3 py-1.5 text-sm transition-colors ' +
    (active ? 'bg-tulip text-[#08131A]' : 'border border-line text-stone hover:border-tulip hover:text-ink');
  const field = 'w-full rounded-xl border border-line bg-ivory px-3 py-2 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip';

  return (
    <div className="mx-auto max-w-6xl">
      <CrmHeader title="Recruiting" />
      <p className="mx-auto -mt-3 mb-6 max-w-2xl text-center text-sm text-stone">
        People who could audit condition reports in Dallas. Set a stage as you reach out and keep notes here. Nobody on
        this list has been contacted by the system.
      </p>

      <div className="mb-3 flex flex-wrap justify-center gap-2">
        <Link href={href({ stage: null })} className={chip(!stage)}>All · {rows.length}</Link>
        {STAGES.map((s) => (
          <Link key={s} href={href({ stage: s })} className={chip(stage === s)}>
            {STAGE_LABELS[s]} · {count(s)}
          </Link>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap justify-center gap-2">
        <Link href={href({ fit: null })} className={chip(!fit)}>Any fit</Link>
        {(['A', 'B', 'C'] as const).map((f) => (
          <Link key={f} href={href({ fit: f })} className={chip(fit === f)}>
            {f} · {FIT_NOTE[f]}
          </Link>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty>{rows.length === 0 ? 'No candidates yet. Add the first one below.' : 'No candidates match these filters.'}</Empty>
      ) : (
        <Table
          head={
            <tr>
              <Th>Candidate</Th>
              <Th>Fit</Th>
              <Th>Reach them</Th>
              <Th>Stage</Th>
              <Th>Notes</Th>
            </tr>
          }
        >
          {shown.map((c) => (
            <tr key={c.id} className="align-top hover:bg-blush/30">
              <Td>
                <div className="font-medium text-ink">{c.name}</div>
                <div className="mt-0.5 text-xs text-stone">
                  {[c.title, c.employer].filter(Boolean).join(' · ') || '—'}
                </div>
                <div className="mt-0.5 text-xs text-stone">
                  {[c.city, c.in_role_since ? `in role since ${c.in_role_since}` : null].filter(Boolean).join(' · ')}
                </div>
                {c.looks_available && (
                  <span className="mt-1.5 inline-block rounded-full bg-[#FBBF24]/15 px-2 py-0.5 text-[11px] text-[#FBBF24]">
                    {c.looks_available}
                  </span>
                )}
                {c.source_note && <div className="mt-1.5 max-w-xs text-xs text-stone">{c.source_note}</div>}
              </Td>
              <Td>
                <span className="font-display text-base text-ink">{c.fit ?? '—'}</span>
                <div className="text-[11px] text-stone">{c.background ?? ''}</div>
              </Td>
              <Td>
                {c.email ? (
                  <a href={`mailto:${c.email}`} className="block break-all text-tulip hover:underline">{c.email}</a>
                ) : (
                  <span className="block text-stone">No email found</span>
                )}
                {c.email && c.email_status && <span className="block text-[11px] text-stone">{c.email_status}</span>}
                {c.phone && <a href={`tel:${c.phone}`} className="mt-1 block text-tulip hover:underline">{c.phone}</a>}
                {c.linkedin_url && (
                  <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="mt-1 block text-tulip hover:underline">
                    LinkedIn profile
                  </a>
                )}
              </Td>
              <Td>
                <StageSelect id={c.id} stage={c.stage} />
                {c.last_contact_on && <div className="mt-1 text-center text-[11px] text-stone">Contacted {c.last_contact_on}</div>}
              </Td>
              <Td>
                <NotesBox id={c.id} notes={c.notes} />
              </Td>
            </tr>
          ))}
        </Table>
      )}

      <form action={addCandidate} className="panel mx-auto mt-8 max-w-3xl p-5 sm:p-6">
        <h2 className="mb-4 text-center font-display text-lg">Add a candidate</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-stone">Name<input name="name" required className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">Role you’re hiring for<input name="role_sought" defaultValue="Condition report auditor" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">Current title<input name="title" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">Current employer<input name="employer" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">City<input name="city" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">Email<input name="email" type="email" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">Phone<input name="phone" className={field + ' mt-1'} /></label>
          <label className="text-xs text-stone">LinkedIn address<input name="linkedin_url" placeholder="https://www.linkedin.com/in/…" className={field + ' mt-1'} /></label>
        </div>
        <div className="mt-4 text-center">
          <button className="rounded-full bg-tulip px-5 py-2.5 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark">
            Add candidate
          </button>
        </div>
      </form>
    </div>
  );
}
