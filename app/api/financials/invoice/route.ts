import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/crm/data';
import { getInvoiceDetail } from '@/lib/integrations/pdsbooks';
import { getInvoiceCrew } from '@/lib/production/invoiceCrew';

export const dynamic = 'force-dynamic';

// One invoice's line items and payments, for the A/R list's inline detail.
// Owner/admin only, like the Financials pages themselves.
export async function GET(req: Request) {
  const profile = await getCurrentProfile();
  if (profile?.role !== 'owner' && profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  }
  const n = (new URL(req.url).searchParams.get('n') ?? '').trim().slice(0, 40);
  if (!n) return NextResponse.json({ error: 'No invoice chosen.' }, { status: 400 });
  const res = await getInvoiceDetail(n);
  if (res.status === 'error') return NextResponse.json({ error: res.message }, { status: 502 });
  if (res.status !== 'ok' || !res.data) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
  const d = res.data;
  // Who produced the work, by writer and photographer; never blocks the invoice.
  const crew = await getInvoiceCrew(d).catch(() => null);
  return NextResponse.json({
    crew,
    memo: d.memo,
    total: d.total,
    balance: d.balance,
    lines: d.lines.filter((l) => l.amount !== 0),
    payments: d.payments,
  });
}
