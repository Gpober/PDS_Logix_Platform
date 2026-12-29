import Link from 'next/link';

// Shown on the Mailbox and Documents pages when Google is not ready, with the
// one thing that fixes it.
export function GoogleGate({ reason, message }: { reason: string; message: string }) {
  const canFix = reason === 'not_connected' || reason === 'needs_reconnect';
  return (
    <div className="panel mx-auto max-w-xl p-8 text-center">
      <p className="text-sm text-ink">{message}</p>
      {canFix && (
        <Link href="/crm/settings" className="mt-4 inline-block rounded-full bg-tulip px-5 py-2.5 text-sm font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark">
          {reason === 'needs_reconnect' ? 'Reconnect Google in Settings' : 'Connect Google in Settings'}
        </Link>
      )}
      {reason === 'not_configured' && <p className="mt-2 text-xs text-stone">The site is missing its Google client settings.</p>}
    </div>
  );
}
