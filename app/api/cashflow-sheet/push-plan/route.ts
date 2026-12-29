import { NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getCurrentProfile } from '@/lib/crm/data';
import { getAuthedClient } from '@/lib/integrations/google';
import { buildCashForecast } from '@/lib/crm/forecast';
import { buildSheetValues } from '@/lib/crm/cashflowSheet';
import { PLAN_SHEET_ID, PLATFORM_TAB } from '@/lib/crm/excelPlan';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// POST → copy the platform forecast into the "Platform Forecast" tab of the
// owner's Excel-style sheet. Only that tab is touched; the owner's own tabs and
// formulas are never written.
export async function POST() {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const auth = await getAuthedClient();
  if (!auth) return NextResponse.json({ error: 'Connect Google first.' }, { status: 400 });
  try {
    const sheets = google.sheets({ version: 'v4', auth });
    const meta = await sheets.spreadsheets.get({ spreadsheetId: PLAN_SHEET_ID, fields: 'sheets.properties.title' });
    const has = (meta.data.sheets ?? []).some((s) => s.properties?.title === PLATFORM_TAB);
    if (!has) {
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: PLAN_SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: PLATFORM_TAB } } }] } });
    }
    const f = await buildCashForecast({ weeks: 26 });
    const values = buildSheetValues(f, []);
    values.unshift([`Copied from the PDS platform ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Read-only copy: edit your own tabs, not this one.`]);
    await sheets.spreadsheets.values.clear({ spreadsheetId: PLAN_SHEET_ID, range: `'${PLATFORM_TAB}'!A1:AB200` });
    await sheets.spreadsheets.values.update({ spreadsheetId: PLAN_SHEET_ID, range: `'${PLATFORM_TAB}'!A1`, valueInputOption: 'USER_ENTERED', requestBody: { values } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to write to the sheet.' }, { status: 500 });
  }
}
