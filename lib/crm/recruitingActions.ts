'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabase } from '@/lib/supabase/server';
import { STAGES, type Stage } from './recruitingStages';

// Row-level security on the table limits these to owners and admins.

const clean = (v: FormDataEntryValue | null, max = 2000) => {
  const t = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return t === '' ? null : t;
};

export async function setCandidateStage(id: string, stage: string): Promise<void> {
  if (!STAGES.includes(stage as Stage)) throw new Error('Unknown stage.');
  const sb = await createServerSupabase();
  const patch: Record<string, unknown> = { stage, updated_at: new Date().toISOString() };
  if (stage === 'contacted') patch.last_contact_on = new Date().toISOString().slice(0, 10);
  const { error } = await sb.from('recruiting_candidates').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePath('/crm/recruiting');
}

export async function setCandidateNotes(id: string, notes: string): Promise<void> {
  const sb = await createServerSupabase();
  const { error } = await sb
    .from('recruiting_candidates')
    .update({ notes: notes.trim().slice(0, 4000) || null, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePath('/crm/recruiting');
}

export async function addCandidate(form: FormData): Promise<void> {
  const name = clean(form.get('name'), 200);
  if (!name) throw new Error('A name is required.');
  const linkedin = clean(form.get('linkedin_url'), 500);
  const sb = await createServerSupabase();
  const { error } = await sb.from('recruiting_candidates').insert({
    name,
    title: clean(form.get('title'), 200),
    employer: clean(form.get('employer'), 200),
    city: clean(form.get('city'), 120),
    email: clean(form.get('email'), 200),
    phone: clean(form.get('phone'), 60),
    linkedin_url: linkedin && /^https?:\/\//i.test(linkedin) ? linkedin : null,
    role_sought: clean(form.get('role_sought'), 200) ?? 'Condition report auditor',
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm/recruiting');
}

export async function setCandidatesStage(ids: string[], stage: string): Promise<void> {
  if (!STAGES.includes(stage as Stage)) throw new Error('Unknown stage.');
  const list = ids.filter((id) => typeof id === 'string').slice(0, 1000);
  if (!list.length) return;
  const sb = await createServerSupabase();
  const patch: Record<string, unknown> = { stage, updated_at: new Date().toISOString() };
  if (stage === 'contacted') patch.last_contact_on = new Date().toISOString().slice(0, 10);
  const { error } = await sb.from('recruiting_candidates').update(patch).in('id', list);
  if (error) throw new Error(error.message);
  revalidatePath('/crm/recruiting');
}
