import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { getPlaidClient, getPlaidCountryCodes, getPlaidProducts, isPlaidConfigured } from '@/lib/integrations/plaid';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// POST → a Plaid Link token to open the bank-connect flow on the client.
export async function POST() {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  }
  if (!isPlaidConfigured()) {
    return NextResponse.json({ error: 'Plaid isn’t configured — set PLAID_CLIENT_ID, PLAID_SECRET, and SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });
  }
  try {
    const resp = await getPlaidClient().linkTokenCreate({
      user: { client_user_id: 'pds-logix' },
      client_name: 'PDS Logix',
      language: 'en',
      country_codes: getPlaidCountryCodes(),
      products: getPlaidProducts(),
    });
    return NextResponse.json({ link_token: resp.data.link_token });
  } catch (e) {
    // Plaid says exactly what it refused (wrong key for the environment, a
    // product the account is not approved for, …). Show that instead of a bare
    // "status code 400". Its error body carries no secret.
    const plaid = (e as { response?: { data?: { error_code?: string; error_message?: string; display_message?: string | null } } })?.response?.data;
    const env = (process.env.PLAID_ENV || 'sandbox').toLowerCase();
    if (plaid?.error_code) {
      console.error(`[plaid/link-token] ${plaid.error_code}: ${plaid.error_message ?? ''} (env=${env})`);
      const hint =
        plaid.error_code === 'INVALID_API_KEYS'
          ? ` The Plaid secret does not match the "${env}" environment: check that PLAID_ENV is exactly production and PLAID_SECRET is the Production secret.`
          : plaid.error_code === 'INVALID_PRODUCT' || plaid.error_code === 'PRODUCTS_NOT_SUPPORTED'
            ? ' This Plaid account is not approved for the product being requested.'
            : '';
      return NextResponse.json({ error: `Plaid refused the request (${plaid.error_code}): ${plaid.error_message ?? 'no detail given'}.${hint}`, code: plaid.error_code }, { status: 502 });
    }
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to create link token.' }, { status: 500 });
  }
}
