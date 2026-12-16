-- AuthorityCheck · initial schema (Milestone 2/3 foundation)
-- Apply in the Supabase SQL Editor: Supabase dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: uses IF NOT EXISTS and DROP POLICY IF EXISTS.
--
-- Security model:
--   * RLS is enabled on every table and defaults to deny.
--   * Users see only workspaces they are a member of.
--   * Only owners/admins can mutate workspace data.
--   * api_keys stores only a hash; the hash column is never readable by clients.
--   * Decisions are written by the server (service role) only.
--   * Composite foreign keys prevent cross-tenant references.

-- ============================================================
-- 1. Identity-adjacent tables
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);

-- Signup gate. No RLS policies => no client access; service role only.
create table if not exists public.beta_allowlist (
  email text primary key,
  note text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 2. Tenancy
-- ============================================================

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user on public.workspace_members (user_id);

-- ============================================================
-- 3. Agents
-- ============================================================

create table if not exists public.agents (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  external_id text not null,
  display_name text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'paused', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id),
  unique (workspace_id, external_id),
  unique (workspace_id, id) -- enables composite tenant foreign keys
);

-- ============================================================
-- 4. Authority policies + immutable version history
-- ============================================================

create table if not exists public.authority_policies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid not null,
  principal_user_id uuid references auth.users (id) on delete set null,
  name text not null,
  allowed_actions text[] not null default '{}',
  allowed_resources text[] not null default '{}',
  max_amount numeric check (max_amount is null or max_amount >= 0),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  current_version integer not null default 1 check (current_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, agent_id) references public.agents (workspace_id, id) on delete cascade
);

create index if not exists idx_policies_workspace_agent on public.authority_policies (workspace_id, agent_id);

-- At most one live policy per agent; revoked rows may accumulate as history.
create unique index if not exists uq_agent_active_policy
  on public.authority_policies (workspace_id, agent_id)
  where revoked_at is null;

create table if not exists public.authority_policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.authority_policies (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  version integer not null check (version > 0),
  allowed_actions text[] not null,
  allowed_resources text[] not null,
  max_amount numeric,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  change_reason text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (policy_id, version)
);

create index if not exists idx_policy_versions_policy on public.authority_policy_versions (policy_id, version desc);

-- ============================================================
-- 5. Delegation edges (parent -> child)
-- ============================================================

create table if not exists public.agent_delegations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  parent_agent_id uuid not null,
  child_agent_id uuid not null,
  parent_policy_id uuid references public.authority_policies (id) on delete set null,
  delegated_actions text[] not null default '{}',
  allowed_resources text[] not null default '{}',
  max_amount numeric check (max_amount is null or max_amount >= 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (parent_agent_id <> child_agent_id),
  foreign key (workspace_id, parent_agent_id) references public.agents (workspace_id, id) on delete cascade,
  foreign key (workspace_id, child_agent_id) references public.agents (workspace_id, id) on delete cascade,
  unique (workspace_id, parent_agent_id, child_agent_id)
);

-- ============================================================
-- 6. Agent API credentials (hash only)
-- ============================================================

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid not null,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, agent_id) references public.agents (workspace_id, id) on delete cascade
);

create index if not exists idx_api_keys_agent on public.api_keys (workspace_id, agent_id);

-- ============================================================
-- 7. Audit trail
-- ============================================================

create table if not exists public.authority_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid references public.agents (id) on delete set null,
  policy_id uuid references public.authority_policies (id) on delete set null,
  policy_version integer,
  request_id text,
  action text not null,
  resource text not null,
  amount numeric,
  allowed boolean not null,
  decision_code text not null,
  reason text not null,
  request_payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_decisions_workspace_created
  on public.authority_decisions (workspace_id, created_at desc);

-- ============================================================
-- 8. Helpers (SECURITY DEFINER avoids RLS recursion)
-- ============================================================

create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_admin(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  );
$$;

revoke all on function public.is_workspace_member(uuid) from anon;
revoke all on function public.is_workspace_admin(uuid) from anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

-- Bootstrap: every new auth user gets a profile and a personal workspace.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ws_id uuid;
  ws_name text;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;

  ws_name := coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'My') || '''s workspace';
  insert into public.workspaces (name, created_by) values (ws_name, new.id) returning id into ws_id;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Bootstrap: the creator of a workspace becomes its owner.
create or replace function public.handle_new_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is not null then
    insert into public.workspace_members (workspace_id, user_id, role)
    values (new.id, new.created_by, 'owner')
    on conflict (workspace_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_workspace_created on public.workspaces;
create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- ============================================================
-- 9. Row Level Security
-- ============================================================

alter table public.profiles enable row level security;
alter table public.beta_allowlist enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.agents enable row level security;
alter table public.authority_policies enable row level security;
alter table public.authority_policy_versions enable row level security;
alter table public.agent_delegations enable row level security;
alter table public.api_keys enable row level security;
alter table public.authority_decisions enable row level security;

-- profiles: read/update self only
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- workspaces: members read, admins update; any authenticated user may create one
drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces
  for select to authenticated using (public.is_workspace_member(id));
drop policy if exists workspaces_insert on public.workspaces;
create policy workspaces_insert on public.workspaces
  for insert to authenticated with check (created_by = auth.uid());
drop policy if exists workspaces_update on public.workspaces;
create policy workspaces_update on public.workspaces
  for update to authenticated using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));

-- workspace_members: members read, admins manage
drop policy if exists wm_select on public.workspace_members;
create policy wm_select on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists wm_insert on public.workspace_members;
create policy wm_insert on public.workspace_members
  for insert to authenticated with check (public.is_workspace_admin(workspace_id));
drop policy if exists wm_update on public.workspace_members;
create policy wm_update on public.workspace_members
  for update to authenticated using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id));
drop policy if exists wm_delete on public.workspace_members;
create policy wm_delete on public.workspace_members
  for delete to authenticated using (public.is_workspace_admin(workspace_id));

-- Workspace-scoped tenant tables: members read, admins write.
do $$
declare
  t text;
begin
  foreach t in array array[
    'agents',
    'authority_policies',
    'authority_policy_versions',
    'agent_delegations'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))',
      t || '_select', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_workspace_admin(workspace_id))',
      t || '_insert', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id))',
      t || '_update', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.is_workspace_admin(workspace_id))',
      t || '_delete', t
    );
  end loop;
end;
$$;

-- api_keys: admins may read metadata, but never the hash.
drop policy if exists api_keys_select on public.api_keys;
create policy api_keys_select on public.api_keys
  for select to authenticated using (public.is_workspace_admin(workspace_id));
drop policy if exists api_keys_insert on public.api_keys;
create policy api_keys_insert on public.api_keys
  for insert to authenticated with check (public.is_workspace_admin(workspace_id));
drop policy if exists api_keys_update on public.api_keys;
create policy api_keys_update on public.api_keys
  for update to authenticated using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id));
drop policy if exists api_keys_delete on public.api_keys;
create policy api_keys_delete on public.api_keys
  for delete to authenticated using (public.is_workspace_admin(workspace_id));

revoke select on public.api_keys from anon, authenticated;
grant select (id, workspace_id, agent_id, name, key_prefix, last_used_at, revoked_at, created_at)
  on public.api_keys to authenticated;

-- authority_decisions: members read; only the server (service role) writes.
drop policy if exists decisions_select on public.authority_decisions;
create policy decisions_select on public.authority_decisions
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- beta_allowlist: intentionally no authenticated policies (service role only).

-- ============================================================
-- 10. Seed your own account (edit the email, then run this line)
-- ============================================================
-- insert into public.beta_allowlist (email, note)
-- values ('you@example.com', 'founder')
-- on conflict (email) do nothing;
