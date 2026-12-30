-- Hours worked, one row per person per day, copied hourly from the Connecteam
-- time clocks (Payroll A and Payroll B) so the Operating page can show hours
-- next to photos taken and condition reports written without a live read.
-- paid hours are Connecteam's own dailyTotalWorkHours (unpaid breaks already out).
create table if not exists clock_days (
  clock_user_id text not null,
  work_date     date not null,
  staff_id      uuid references staff (id) on delete set null,
  name          text not null,
  hours         numeric not null default 0,
  first_in      timestamptz,
  last_out      timestamptz,
  synced_at     timestamptz not null default now(),
  primary key (clock_user_id, work_date)
);
create index if not exists clock_days_date_idx on clock_days (work_date);
create index if not exists clock_days_staff_idx on clock_days (staff_id);

alter table clock_days enable row level security;
drop policy if exists clock_days_team_read on clock_days;
create policy clock_days_team_read on clock_days
  for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin','member')));
