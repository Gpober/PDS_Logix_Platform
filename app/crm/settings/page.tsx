import { getCurrentProfile } from '@/lib/crm/data';
import { iamcfoConfigured, iamcfoConnected } from '@/lib/integrations/iamcfo';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { BankConnections } from '@/components/crm/BankConnections';
import { SettingsConnectors } from '@/components/crm/SettingsConnectors';
import { SettingsSocial } from '@/components/crm/SettingsSocial';
import { SettingsGoogle } from '@/components/crm/SettingsGoogle';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const profile = await getCurrentProfile();
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';

  const configured = iamcfoConfigured();
  const connected = configured && (await iamcfoConnected());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <CrmHeader title="Settings" />

      <p className="-mt-3 text-center text-sm text-stone">Connect the outside accounts PDS runs on. Each one is set up once.{' '}
        <a href="/crm/welcome" className="text-tulip hover:underline">See the setup checklist</a>.
      </p>

      <section className="rounded-2xl border border-line bg-white p-6">
        <h2 className="mb-4 text-center font-display text-xl">AI connectors</h2>
        {isOwner ? <SettingsConnectors /> : <Empty>Only an owner or admin can manage connectors.</Empty>}
      </section>

      <section className="rounded-2xl border border-line bg-white p-6">
        <h2 className="mb-1 text-center font-display text-xl">Google: mailbox and Drive</h2>
        <p className="mb-4 text-center text-sm text-stone">One connection powers the Mailbox, Documents, the cash-forecast sheet and emailed reports.</p>
        {isOwner ? <SettingsGoogle /> : <Empty>Only an owner or admin can manage the Google connection.</Empty>}
      </section>

      <section className="rounded-2xl border border-line bg-white p-6">
        <h2 className="mb-4 text-center font-display text-xl">Social media</h2>
        <SettingsSocial />
      </section>

      {/* Bank connections (Plaid) — powers live cash + the forecast */}
      <section className="rounded-2xl border border-line bg-white p-6">
        <div className="mb-4 text-center">
          <h2 className="font-display text-xl">Bank connections</h2>
          <p className="mt-1 text-sm text-stone">
            Link your bank through Plaid for live cash on hand — the starting point for cash forecasting.
          </p>
        </div>
        {isOwner ? <BankConnections /> : <Empty>Only an owner or admin can manage bank connections.</Empty>}
      </section>

      <section className="rounded-2xl border border-line bg-white p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl">QuickBooks Online</h2>
            <p className="mt-1 text-sm text-stone">
              Invoices and bills post to the Pride Dealer Services books, managed through the I AM CFO
              platform — there’s no separate QuickBooks login here.
            </p>
          </div>
          <span
            className={
              'rounded-full px-3 py-1 text-xs font-medium ' +
              (connected ? 'bg-sage/20 text-sage' : 'bg-stone/15 text-stone')
            }
          >
            {connected ? 'Connected' : configured ? 'Not reachable' : 'Not configured'}
          </span>
        </div>

        <div className="mt-5">
          {!isOwner ? (
            <Empty>Only an owner or admin can view the QuickBooks connection.</Empty>
          ) : !configured ? (
            <Empty>
              Set <code>IAMCFO_API_URL</code> and <code>IAMCFO_API_TOKEN</code> in the environment (the
              books live under the <code>pdslogix</code> org in I AM CFO), then reload this page.
            </Empty>
          ) : connected ? (
            <p className="text-sm text-stone">
              Connected to the Pride Dealer Services books via I AM CFO (org <code>pdslogix</code>). Send a
              job to QuickBooks from any job page, or ask Zordon to invoice.
            </p>
          ) : (
            <Empty>
              The I AM CFO partner API is configured but the books aren’t reachable — check the token and
              that QuickBooks is connected for the <code>pdslogix</code> org on I AM CFO.
            </Empty>
          )}
        </div>
      </section>
    </div>
  );
}
