'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import { CrewBreakdown } from '@/components/crm/CrewBreakdown';
import type { InvoiceCrew } from '@/lib/production/invoiceCrew';

const usd2 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const fd = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');

interface Line { description: string | null; product: string | null; klass: string | null; qty: number; rate: number; amount: number }
interface Payment { date: string | null; amount: number; reference: string | null; reversed: boolean }
interface Detail { memo: string | null; lines: Line[]; payments: Payment[]; crew: InvoiceCrew | null }

export interface InvoiceRowData {
  number: string; customer: string; location: string | null; date: string; due: string | null;
  balance: number; daysPastDue: number; source: string | null;
}

// An open-invoice row that opens its line items right where it sits: tap the
// invoice number and the lines and payments appear below, no page change.
export function InvoiceRow({ inv }: { inv: InvoiceRowData }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');

  const load = async () => {
    setState('loading');
    try {
      const res = await fetch(`/api/financials/invoice?n=${encodeURIComponent(inv.number)}`);
      if (!res.ok) throw new Error('failed');
      setDetail(await res.json());
      setState('idle');
    } catch {
      setState('error');
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !detail && state !== 'loading') void load();
  };

  return (
    <Fragment>
      <tr className="hover:bg-blush/30">
        <td data-label="Invoice" className="px-4 py-2.5 text-center">
          <button type="button" onClick={toggle} aria-expanded={open} className="inline-flex items-center gap-1.5 text-tulip hover:underline">
            <span aria-hidden className="text-xs">{open ? '▾' : '▸'}</span>{inv.number}
          </button>
        </td>
        <td data-primary="" className="px-4 py-2.5 text-ink">
          {inv.customer}
          {inv.location && !inv.customer.includes(inv.location) ? <span className="block text-xs text-stone">{inv.location}</span> : null}
          {inv.source === 'qbo_migration' ? <span className="block text-xs text-stone">Carried over from QuickBooks</span> : null}
        </td>
        <td data-label="Dated" className="whitespace-nowrap px-4 py-2.5 text-center text-stone">{fd(inv.date)}</td>
        <td data-label="Due" className="whitespace-nowrap px-4 py-2.5 text-center text-stone">{fd(inv.due)}</td>
        <td data-label="Days late" className={'px-4 py-2.5 text-center tabular-nums ' + (inv.daysPastDue > 0 ? 'text-[#F87171]' : 'text-stone')}>{inv.daysPastDue > 0 ? inv.daysPastDue : 'Not due'}</td>
        <td data-label="Balance" className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-ink">{usd2(inv.balance)}</td>
      </tr>
      {open && (
        <tr className="bg-ivory/40">
          <td colSpan={6} data-primary="" className="px-4 py-3">
            {state === 'loading' && !detail ? <p className="text-center text-xs text-stone">Loading line items…</p> : null}
            {state === 'error' ? <p className="text-center text-xs text-[#F87171]">Couldn’t load this invoice. <button type="button" onClick={() => void load()} className="underline">Try again</button></p> : null}
            {detail && (
              <div className="space-y-3 text-sm">
                {detail.memo ? <p className="text-stone">{detail.memo}</p> : null}
                {detail.lines.length === 0 ? <p className="text-stone">The books hold the total for this invoice but not its lines.</p> : (
                  <div className="space-y-1.5">
                    {detail.lines.map((l, i) => (
                      <div key={i} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-ink">{l.product ?? l.description ?? 'Line'}{l.klass ? <span className="ml-2 text-xs text-stone">{l.klass}</span> : null}</p>
                          {l.description && l.product ? <p className="text-xs text-stone">{l.description}</p> : null}
                          <p className="text-xs text-stone">{l.qty.toLocaleString('en-US')} × {usd2(l.rate)}</p>
                        </div>
                        <p className="shrink-0 tabular-nums text-ink">{usd2(l.amount)}</p>
                      </div>
                    ))}
                  </div>
                )}
                {detail.crew ? <CrewBreakdown crew={detail.crew} /> : null}
                {detail.payments.length > 0 && (
                  <div className="border-t border-line pt-2 text-xs text-stone">
                    {detail.payments.map((p, i) => (
                      <p key={i}>Paid {usd2(p.amount)}{p.date ? ` on ${fd(p.date)}` : ''}{p.reference ? ` · ${p.reference}` : ''}{p.reversed ? ' · reversed' : ''}</p>
                    ))}
                  </div>
                )}
                <p className="text-right text-xs"><Link href={`/crm/financials/invoice?n=${encodeURIComponent(inv.number)}`} className="text-tulip hover:underline">Full invoice ›</Link></p>
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}
