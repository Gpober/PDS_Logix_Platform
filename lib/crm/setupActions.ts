'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/crm/data';
import { saveSetupVideo, videoEmbedUrl } from '@/lib/crm/setup';

/** Save or clear the walkthrough video link. Owners and admins only. */
export async function setSetupVideo(form: FormData): Promise<void> {
  const me = await getCurrentProfile();
  if (me?.role !== 'owner' && me?.role !== 'admin') throw new Error('Only an owner or admin can change this.');
  const raw = String(form.get('url') ?? '').trim().slice(0, 500);
  if (raw && !videoEmbedUrl(raw)) redirect('/crm/welcome?video=bad#video');
  await saveSetupVideo(raw || null);
  revalidatePath('/crm/welcome');
  redirect('/crm/welcome?video=saved#video');
}
