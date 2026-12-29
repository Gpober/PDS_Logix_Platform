-- Recruiting pipeline: people PDS may hire, and where each one stands.
-- Owner/admin only, like the rest of the people data.
create table if not exists public.recruiting_candidates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role_sought text not null default 'Condition report auditor',
  title text,
  employer text,
  background text,
  city text,
  in_role_since text,
  email text,
  email_status text,
  phone text,
  linkedin_url text,
  fit text,                 -- A / B / C from the first screen
  looks_available text,     -- a public signal they may be looking, if any
  source_note text,         -- what the screen noticed
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'replied', 'interview', 'offer', 'hired', 'passed')),
  notes text,               -- the team's own notes
  last_contact_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recruiting_candidates_stage_idx on public.recruiting_candidates (stage);

alter table public.recruiting_candidates enable row level security;

drop policy if exists recruiting_candidates_owner_admin on public.recruiting_candidates;
create policy recruiting_candidates_owner_admin on public.recruiting_candidates
  for all to authenticated using (is_owner_admin()) with check (is_owner_admin());

revoke all on public.recruiting_candidates from anon;
