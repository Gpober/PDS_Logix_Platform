import { hqHandler, keyAuthorized, forbidden } from '@/lib/hq/server';

export const runtime = 'nodejs';
// A books re-sync re-pulls the whole ledger window and can run for minutes. At
// 60s the call would time out here while the sync carried on upstream, which
// reads as a failure that isn't one.
export const maxDuration = 300;

/** The original form: GET /api/hq?key=<token>. Unchanged behaviour. */
const guarded = async (request: Request) =>
  (await keyAuthorized(new URL(request.url).searchParams.get('key'))) ? hqHandler(request) : forbidden();

export { guarded as GET, guarded as POST, guarded as DELETE };
