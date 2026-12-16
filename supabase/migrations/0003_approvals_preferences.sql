-- 0003_approvals_preferences.sql
-- Adds approval requests (for complex actions) and per-agent preferences.

alter table public.agents
  add column if not exists preferences jsonb not null default '{}'::jsonb;

create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  policy_id uuid references public.authority_policies (id) on delete set null,
  decision_id uuid references public.authority_decisions (id) on delete set null,
  event_id uuid references public.usage_events (id) on delete set null,
  action text not null,
  resource text not null,
  amount numeric,
  reason text not null,
  risk_reasons jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','denied')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  resolution_note text
);

create index if not exists idx_approval_requests_workspace_status
  on public.approval_requests (workspace_id, status, requested_at desc);
create index if not exists idx_approval_requests_agent
  on public.approval_requests (workspace_id, agent_id, action, resource, status);

alter table public.approval_requests enable row level security;

create policy "approval_requests: member select" on public.approval_requests
  for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy "approval_requests: admin insert" on public.approval_requests
  for insert to authenticated
  with check (public.is_workspace_admin(workspace_id));
create policy "approval_requests: admin update" on public.approval_requests
  for update to authenticated
  using (public.is_workspace_admin(workspace_id))
  with check (public.is_workspace_admin(workspace_id));

notify pgrst, 'reload schema';
