import { getCurrentProfile } from '@/lib/crm/data';
import { listCandidates } from '@/lib/crm/recruiting';
import { addCandidate } from '@/lib/crm/recruitingActions';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { RecruitingTable } from '@/components/crm/RecruitingTable';

export const dynamic = 'force-dynamic';

export default async function RecruitingPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (
      <>
        <CrmHeader title="Recruiting" />
        <Empty>Recruiting is available to owners and admins.</Empty>
      </>
    );
  }

  const { ready, rows } = await listCandidates();
  if (!ready) {
    return (
      <>
        <CrmHeader title="Recruiting" />
        <Empty>The recruiting list hasn’t been set up in the database yet.</Empty>
      </>
    );
  }

  const field = 'w-full rounded-xl border border-line bg-ivory px-3 py-2 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip';

  return (
    <div className="mx-auto max-w-7xl">
      <CrmHeader title="Recruiting" />
      <p className="mx-auto -mt-3 mb-6 max-w-2xl text-center text-sm text-stone">
        People who could audit condition reports in Dallas. Set a stage as you reach out and keep notes here. Nobody on
        this list has been contacted by the system.
      </p>

      <RecruitingTable rows={rows} />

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
