import Link from 'next/link';
import { getCurrentProfile } from '@/lib/crm/data';
import { listDrive } from '@/lib/integrations/googleWorkspace';
import { CrmHeader, Empty } from '@/components/crm/ui';
import { GoogleGate } from '@/components/crm/GoogleGate';
import { ExportButton } from '@/components/crm/ExportButton';

export const dynamic = 'force-dynamic';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const size = (n: number | null) => (n === null ? '' : n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ folder?: string; q?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return (
      <>
        <CrmHeader title="Documents" />
        <Empty>Documents are available to owners and admins.</Empty>
      </>
    );
  }
  const sp = await searchParams;
  const search = (sp.q ?? '').slice(0, 120);
  const res = await listDrive({ folder: sp.folder, search });

  if (!res.ok) {
    return (
      <>
        <CrmHeader title="Documents" />
        <GoogleGate reason={res.reason} message={res.message} />
      </>
    );
  }
  const folders = res.items.filter((i) => i.kind === 'folder');
  const files = res.items.filter((i) => i.kind === 'file');

  return (
    <div className="mx-auto max-w-6xl">
      <CrmHeader
        title="Documents"
        extra={<ExportButton raw fileName="PDS documents list" sheet="Documents" rows={res.items.map((i) => ({ Name: i.name, Type: i.type, Modified: when(i.modified), Owner: i.owner ?? '', Link: i.link ?? '' }))} />}
      />
      <p className="-mt-3 mb-5 text-center text-sm text-stone">
        {res.account ? `Google Drive for ${res.account}` : 'Connected Google Drive'} · read-only here. Files open in Drive.
      </p>

      <form action="/crm/documents" className="mx-auto mb-5 flex max-w-2xl gap-2">
        <input name="q" defaultValue={search} placeholder="Search file names and contents" className="min-w-0 flex-1 rounded-full border border-line bg-ivory px-5 py-2.5 text-sm text-ink outline-none placeholder:text-stone focus:border-tulip" />
        <button className="rounded-full bg-tulip px-5 py-2.5 text-sm font-semibold text-[#08131A] hover:bg-tulip-dark">Search</button>
      </form>

      <div className="mb-4 text-center text-sm text-stone">
        {search ? (
          <>Results for “{search}” · <Link href="/crm/documents" className="text-tulip hover:underline">Back to My Drive</Link></>
        ) : res.folder ? (
          <>
            <Link href="/crm/documents" className="text-tulip hover:underline">My Drive</Link>
            {res.folder.parent && <> · <Link href={`/crm/documents?folder=${res.folder.parent}`} className="text-tulip hover:underline">Up one level</Link></>}
            {' · '}<span className="text-ink">{res.folder.name}</span>
          </>
        ) : (
          <span className="text-ink">My Drive</span>
        )}
      </div>

      {res.items.length === 0 ? (
        <Empty>{search ? 'Nothing matches that search.' : 'This folder is empty.'}</Empty>
      ) : (
        <>
          {folders.length > 0 && (
            <div className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {folders.map((f) => (
                <Link key={f.id} href={`/crm/documents?folder=${f.id}`} className="panel flex items-center gap-3 px-4 py-3 transition-colors hover:border-tulip/60">
                  <span aria-hidden className="text-lg">📁</span>
                  <span className="min-w-0 truncate text-sm text-ink">{f.name}</span>
                </Link>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-line bg-white">
              <table className="w-full text-sm">
                <thead className="border-b border-line text-xs text-stone">
                  <tr>
                    <th className="px-4 py-3 text-center font-medium">Name</th>
                    <th className="px-4 py-3 text-center font-medium">Type</th>
                    <th className="px-4 py-3 text-center font-medium">Modified</th>
                    <th className="px-4 py-3 text-center font-medium">Size</th>
                    <th className="px-4 py-3 text-center font-medium">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {files.map((f) => (
                    <tr key={f.id} className="hover:bg-blush/30">
                      <td className="px-4 py-3">
                        {f.link ? (
                          <a href={f.link} target="_blank" rel="noreferrer" className="text-ink hover:text-tulip hover:underline">{f.name}</a>
                        ) : (
                          <span className="text-ink">{f.name}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-stone">{f.type}</td>
                      <td className="px-4 py-3 text-center text-stone">{when(f.modified)}</td>
                      <td className="px-4 py-3 text-center text-stone">{size(f.size)}</td>
                      <td className="px-4 py-3 text-center text-stone">{f.owner ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
