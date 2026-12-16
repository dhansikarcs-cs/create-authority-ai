-- AuthorityCheck / CREATE · migration 0002
-- Adds the resource-intelligence spine: cumulative resource budgets, normalized
-- telemetry events, alerts, and demo labelling. Safe to re-run.
--
-- Security model (same as 0001):
--   * RLS on every new table, default deny.
--   * Members read workspace rows; only admins mutate alerts.
--   * Telemetry is written by the server (service role / gateway) only.
--   * Demo rows are explicitly tagged so the UI never presents them as real.

-- ============================================================
-- 1. Agents: demo flag
-- ============================================================
alter table public.agents add column if not exists is_demo boolean not null default false;

-- ============================================================
-- 2. Authority: cumulative budgets in addition to per-action ceilings
-- ============================================================
alter table public.authority_policies add column if not exists budget_amount numeric
  check (budget_amount is null or budget_amount >= 0);
alter table public.authority_policies add column if not exists max_tokens bigint
  check (max_tokens is null or max_tokens >= 0);
alter table public.authority_policies add column if not exists max_compute_seconds numeric
  check (max_compute_seconds is null or max_compute_seconds >= 0);
alter table public.authority_policies add column if not exists max_tool_calls integer
  check (max_tool_calls is null or max_tool_calls >= 0);
alter table public.authority_policies add column if not exists is_demo boolean not null default false;

alter table public.authority_policy_versions add column if not exists budget_amount numeric;
alter table public.authority_policy_versions add column if not exists max_tokens bigint;
alter table public.authority_policy_versions add column if not exists max_compute_seconds numeric;
alter table public.authority_policy_versions add column if not exists max_tool_calls integer;
alter table public.authority_policy_versions add column if not exists is_demo boolean not null default false;

-- ============================================================
-- 3. Normalized telemetry events
-- ============================================================
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid references public.agents (id) on delete set null,
  policy_id uuid references public.authority_policies (id) on delete set null,
  policy_version integer,
  request_id text,
  task_id text,
  event_type text not null check (event_type in (
    'token_usage', 'compute_usage', 'financial', 'tool_call', 'data_access'
  )),
  -- observed = measured by an integrated provider; estimated = derived;
  -- simulated = explicitly synthetic / demo.
  source text not null default 'observed' check (source in ('observed', 'estimated', 'simulated')),
  provider text,
  model text,
  input_tokens bigint check (input_tokens is null or input_tokens >= 0),
  output_tokens bigint check (output_tokens is null or output_tokens >= 0),
  compute_seconds numeric check (compute_seconds is null or compute_seconds >= 0),
  cpu_seconds numeric check (cpu_seconds is null or cpu_seconds >= 0),
  gpu_seconds numeric check (gpu_seconds is null or gpu_seconds >= 0),
  memory_mb numeric check (memory_mb is null or memory_mb >= 0),
  amount numeric check (amount is null or amount >= 0),
  currency text not null default 'USD',
  tool_name text,
  api_endpoint text,
  data_resource text,
  data_operation text,
  status text not null default 'allowed' check (status in ('allowed', 'blocked', 'pending', 'error')),
  enforcement_code text,
  metadata jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_workspace_created
  on public.usage_events (workspace_id, created_at desc);
create index if not exists idx_usage_agent_created
  on public.usage_events (workspace_id, agent_id, created_at desc);
create index if not exists idx_usage_type_created
  on public.usage_events (workspace_id, event_type, created_at desc);

-- ============================================================
-- 4. Alerts
-- ============================================================
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid references public.agents (id) on delete set null,
  policy_id uuid references public.authority_policies (id) on delete set null,
  source_event_id uuid references public.usage_events (id) on delete set null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low', 'info')),
  category text not null check (category in ('authority', 'resource', 'security', 'evidence')),
  title text not null,
  description text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_alerts_workspace_status
  on public.alerts (workspace_id, status, created_at desc);

-- Decisions get a demo flag so the audit view can label synthetic rows.
alter table public.authority_decisions add column if not exists is_demo boolean not null default false;

-- ============================================================
-- 5. RLS
-- ============================================================
alter table public.usage_events enable row level security;
alter table public.alerts enable row level security;

-- Telemetry: members read; only the server writes (no insert/update policies).
drop policy if exists usage_events_select on public.usage_events;
create policy usage_events_select on public.usage_events
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Alerts: members read; admins acknowledge/resolve through the app.
drop policy if exists alerts_select on public.alerts;
create policy alerts_select on public.alerts
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists alerts_update on public.alerts;
create policy alerts_update on public.alerts
  for update to authenticated
  using (public.is_workspace_admin(workspace_id))
  with check (public.is_workspace_admin(workspace_id));

-- Explicit table privileges (RLS still applies).
grant select on public.usage_events to authenticated;
grant select, update on public.alerts to authenticated;
