import { createServerSupabase } from '@/lib/supabase/server';

import { STAGES, STAGE_LABELS, type Stage } from './recruitingStages';

export { STAGES, STAGE_LABELS, type Stage };

export interface Candidate {
  id: string;
  name: string;
  role_sought: string;
  title: string | null;
  employer: string | null;
  background: string | null;
  city: string | null;
  in_role_since: string | null;
  email: string | null;
  email_status: string | null;
  phone: string | null;
  linkedin_url: string | null;
  fit: string | null;
  looks_available: string | null;
  source_note: string | null;
  stage: Stage;
  notes: string | null;
  last_contact_on: string | null;
  updated_at: string;
}

// `ready` is false when the table has not been created yet, so the page can
// say that instead of failing.
export async function listCandidates(): Promise<{ ready: boolean; rows: Candidate[] }> {
  const sb = await createServerSupabase();
  const { data, error } = await sb
    .from('recruiting_candidates')
    .select('*')
    .order('fit', { ascending: true, nullsFirst: false })
    .order('name');
  if (error) return { ready: false, rows: [] };
  return { ready: true, rows: (data ?? []) as Candidate[] };
}
