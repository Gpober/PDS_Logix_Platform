import { getCurrentProfile } from '@/lib/crm/data';
import { booksConfigured, ledgerWriteConfigured } from '@/lib/integrations/pdsbooks';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { BankConnections } from '@/components/crm/BankConnections';
import { SettingsConnectors } from '@/components/crm/SettingsConnectors';
import { SettingsSocial } from '@/components/crm/SettingsSocial';
import { SettingsGoogle } from '@/components/crm/SettingsGoogle';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const profile = await getCurrentProfile();
  const isOwner = profile?.role === 'owner' || profile?.role === 'admin';

  const booksOn = booksConfigured();
  const canWrite = ledgerWriteConfigured();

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
            <h2 className="font-display text-xl">Books</h2>
            <p className="mt-1 text-sm text-stone">
              Pride Dealer Services keeps its books in I AM CFO. QuickBooks was retired on November 19, 2026; its history
              was carried over. The financial reports here read those books directly.
            </p>
          </div>
          <span className={'rounded-full px-3 py-1 text-xs font-medium ' + (booksOn ? 'bg-[#34D399]/15 text-[#34D399]' : 'bg-stone/15 text-stone')}>
            {booksOn ? 'Connected' : 'Not connected'}
          </span>
        </div>
        <p className="mt-4 text-center text-sm text-stone">
          {!booksOn
            ? 'This site is not connected to the books yet.'
            : canWrite
              ? 'Zordon can read the books, and can post an invoice or record a payment after you confirm it.'
              : 'Zordon can read the books. Posting invoices and recording payments from here is not switched on yet.'}
        </p>
      </section>
    </div>
  );
}
