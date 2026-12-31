import { hqHandler, keyAuthorized, forbidden } from '@/lib/hq/server';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * The path form: GET /api/hq/<token>. Returns exactly what /api/hq?key=<token>
 * returns, through the same key check (so a valid call stamps last_used_at the
 * same way, and a bad one is 403 {"error":"forbidden"}).
 *
 * For clients that can swap a stored credential into the URL path or a header
 * but not into a query string. The token is the credential, as in the query
 * form: it will appear in request logs, so treat logs as sensitive and revoke
 * a link on the Settings page if one leaks.
 */
const guarded = async (request: Request, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  let key: string;
  try { key = decodeURIComponent(token); } catch { return forbidden(); }
  return (await keyAuthorized(key)) ? hqHandler(request) : forbidden();
};

export { guarded as GET, guarded as POST, guarded as DELETE };
