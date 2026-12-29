-- Connector links created on the Settings page. Only a hash of each link's
-- secret is stored; the link itself is shown once, when it is created.
-- No policies: the table is reachable by the server (service role) only.
create table if not exists public.mcp_connectors (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  token_hash text not null unique,
  token_prefix text not null,
  created_by uuid,
  created_by_email text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.mcp_connectors enable row level security;
revoke all on public.mcp_connectors from anon, authenticated;
