import Link from 'next/link';

// The signed-out front door. This is an internal site for PDS staff, so it says
// what it is and where to sign in, and nothing else.
export function Entry() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-5 py-12 text-ink">
      <div className="w-full max-w-sm text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pride-logo-white.png" alt="Pride Dealer Services" className="mx-auto h-28 w-auto" />
        <h1 className="mt-5 font-display text-3xl">
          PDS Logix<span className="text-tulip">.</span>
        </h1>
        <p className="mt-2 text-sm text-stone">Internal site for Pride Dealer Services staff.</p>

        <div className="mt-8 space-y-3">
          <Link
            href="/login"
            className="block rounded-full bg-tulip px-6 py-3.5 text-base font-semibold text-[#08131A] transition-colors hover:bg-tulip-dark"
          >
            Sign in
          </Link>
          <Link
            href="/login?next=/portal"
            className="block rounded-full border border-line px-6 py-3.5 text-base text-ink transition-colors hover:border-tulip"
          >
            Field crew portal
          </Link>
        </div>

        <p className="mt-8 text-xs text-stone">For authorized staff only. If you need access, ask your manager.</p>
      </div>
      <p className="mt-12 text-xs text-stone">Powered by I AM CFO</p>
    </main>
  );
}
