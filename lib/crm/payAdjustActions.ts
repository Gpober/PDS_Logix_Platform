'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/crm/data';
import { saveRunAdjust } from '@/lib/crm/payAdjust';

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

async function ownerOnly() {
  const me = await getCurrentProfile();
  if (me?.role !== 'owner' && me?.role !== 'admin') throw new Error('Only an owner or admin can change payroll.');
}

function back(form: FormData, note: string): never {
  const run = String(form.get('run') ?? '');
  redirect(`/crm/pay?${/^-?\d+$/.test(run) ? `run=${run}&` : ''}saved=${note}#this-pay-date`);
}

/** Take the Pensacola rent off this pay date's checks, or put it back. */
export async function setRentDeducted(form: FormData): Promise<void> {
  await ownerOnly();
  const payDate = form.get('payDate');
  if (!isDay(payDate)) throw new Error('Missing pay date.');
  const on = form.get('on') === '1';
  await saveRunAdjust(payDate, { rent: on });
  revalidatePath('/crm/pay');
  back(form, on ? 'rent-on' : 'rent-off');
}

/** Set how many condition reports Bonilla is paid for on this pay date (0 clears it). */
export async function setBonillaCrs(form: FormData): Promise<void> {
  await ownerOnly();
  const payDate = form.get('payDate');
  if (!isDay(payDate)) throw new Error('Missing pay date.');
  const n = Number(String(form.get('crs') ?? '').trim() || '0');
  if (!Number.isFinite(n) || n < 0 || n > 5000) back(form, 'crs-bad');
  await saveRunAdjust(payDate, { bonillaCrs: Math.floor(n) });
  revalidatePath('/crm/pay');
  back(form, 'crs');
}
