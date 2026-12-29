-- Three tables were open to anyone holding the public (anon) key: read, write and
-- delete. They are only written by the nightly sync (service role) and read through
-- the security-definer function production_sync_status(), so they need no public access.
--
-- Applied to the live project on 2026-12-29; this file mirrors it.
alter table public.connecteam_staff_map enable row level security;
alter table public.production_sync_log enable row level security;
alter table public.production_entry_date_backup_20260922 enable row level security;

revoke all on public.connecteam_staff_map from anon, authenticated;
revoke all on public.production_sync_log from anon, authenticated;
revoke all on public.production_entry_date_backup_20260922 from anon, authenticated;
