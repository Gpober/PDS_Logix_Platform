-- Small key/value settings the server keeps for itself, e.g. the id of PDS's
-- profile at the social posting service. Row level security is on with no
-- policies: only the service role reads or writes it.
--
-- Applied to the live project on 2026-12-29; this file mirrors it.
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
