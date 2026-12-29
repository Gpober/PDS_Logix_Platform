-- These functions change production data and run with owner rights. Anyone holding
-- the public (anon) key could call them. They are only called by the nightly sync
-- edge function, which uses the service role, so public access is removed.
--
-- Left as they were, on purpose: production_report, production_entries_raw,
-- production_health, production_sync_status and force_production_sync. The Connecteam
-- connector calls those with the anon key.
--
-- Applied to the live project on 2026-12-29; this file mirrors it.
revoke execute on function public.ingest_production(jsonb) from public, anon, authenticated;
revoke execute on function public.redate_production_entries(jsonb) from public, anon, authenticated;
revoke execute on function public.retype_production_entries(jsonb) from public, anon, authenticated;
revoke execute on function public.revin_production_entries(jsonb) from public, anon, authenticated;
revoke execute on function public.claim_unformed_production_rows() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.ingest_production(jsonb) to service_role;
grant execute on function public.redate_production_entries(jsonb) to service_role;
grant execute on function public.retype_production_entries(jsonb) to service_role;
grant execute on function public.revin_production_entries(jsonb) to service_role;
grant execute on function public.claim_unformed_production_rows() to service_role;
