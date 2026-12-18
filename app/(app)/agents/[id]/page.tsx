import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  Cpu,
  GitBranch,
  KeyRound,
  Pause,
  Play,
  ShieldCheck,
  ShieldOff,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatCompact, formatCurrency, formatDateTime, formatRelative, humanize, isExpired } from "@/lib/app/format";
import { agentContinuity, classifyAgentActivity, combineSignals } from "@/lib/app/monitoring";
import { loadLastSeenByAgent } from "@/lib/app/monitoring-data";
import { LiveRefresh } from "@/components/live-refresh";
import {
  Badge,
  DemoBadge,
  EmptyState,
  Meter,
  PageHeader,
  Panel,
  SectionHeader,
  StatusBadge,
  cx,
  tdClass,
  thClass,
  type Tone,
} from "@/components/ui";
import { saveAgentPreferences, setAgentStatus } from "../actions";

export const metadata: Metadata = { title: "Agent profile · Remit" };

type AgentRow = {
  id: string;
  external_id: string;
  display_name: string;
  description: string | null;
  status: "active" | "paused" | "revoked";
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  preferences?: Record<string, unknown> | null;
};

type PolicyRow = {
  id: string;
  name: string;
  allowed_actions: string[] | null;
  allowed_resources: string[] | null;
  max_amount: number | null;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  expires_at: string;
  revoked_at: string | null;
  current_version: number;
  is_demo: boolean;
};

type DelegationRow = {
  id: string;
  parent_agent_id: string;
  child_agent_id: string;
  delegated_actions: string[] | null;
  allowed_resources: string[] | null;
  max_amount: number | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

type AlertRow = {
  id: string;
  severity: string;
  title: string;
  status: string;
  created_at: string;
};

type DecisionRow = {
  id: string;
  action: string;
  resource: string;
  amount: number | null;
  allowed: boolean;
  decision_code: string;
  reason: string;
  created_at: string;
};

type EventRow = {
  id: string;
  event_type: string;
  source: string;
  provider: string | null;
  model: string | null;
  tool_name: string | null;
  data_resource: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  compute_seconds: number | null;
  amount: number | null;
  status: string;
  created_at: string;
};

const SEVERITY_TONE: Record<string, Tone> = {
  critical: "danger",
  high: "warning",
  medium: "info",
  low: "neutral",
  info: "muted",
};

const SOURCE_TONE: Record<string, Tone> = {
  observed: "success",
  estimated: "info",
  simulated: "warning",
};

function EventSummary({ event }: { event: EventRow }) {
  if (event.event_type === "token_usage") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Cpu className="h-3 w-3 text-slate-500" />
        {formatCompact((event.input_tokens ?? 0) + (event.output_tokens ?? 0))} tokens
        {event.model ? <span className="text-slate-600">· {event.model}</span> : null}
      </span>
    );
  }
  if (event.event_type === "financial") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <CircleDollarSign className="h-3 w-3 text-slate-500" />
        {formatCurrency(event.amount ?? 0)}
      </span>
    );
  }
  if (event.event_type === "compute_usage") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Cpu className="h-3 w-3 text-slate-500" />
        {formatCompact(event.compute_seconds ?? 0)}s compute
      </span>
    );
  }
  if (event.event_type === "tool_call") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Wrench className="h-3 w-3 text-slate-500" />
        {event.tool_name ?? "tool call"}
      </span>
    );
  }
  return <span>{event.data_resource ?? humanize(event.event_type)}</span>;
}

export default async function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: agentData } = await supabase
    .from("agents")
    .select("id, external_id, display_name, description, status, is_demo, created_at, updated_at, preferences")
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();

  const agent = (agentData as AgentRow | null) ?? null;
  if (!agent) notFound();

  const pref = (agent.preferences ?? {}) as Record<string, unknown>;
  const requireApprovalForComplex = pref.requireApprovalForComplex === true;
  const notifyOnSimple = pref.notifyOnSimple === true;
  const maxAutoAmount =
    typeof pref.maxAutoAmount === "number" && Number.isFinite(pref.maxAutoAmount) && pref.maxAutoAmount >= 0
      ? pref.maxAutoAmount
      : null;

  const [policyRes, incomingRes, childrenRes, alertsRes, decisionsRes, eventsRes, lastSeen] = await Promise.all([
    supabase
      .from("authority_policies")
      .select(
        "id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, is_demo",
      )
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agent.id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("agent_delegations")
      .select("id, parent_agent_id, child_agent_id, delegated_actions, allowed_resources, max_amount, expires_at, revoked_at, created_at")
      .eq("workspace_id", workspaceId)
      .eq("child_agent_id", agent.id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("agent_delegations")
      .select("id, parent_agent_id, child_agent_id, delegated_actions, allowed_resources, max_amount, expires_at, revoked_at, created_at")
      .eq("workspace_id", workspaceId)
      .eq("parent_agent_id", agent.id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("alerts")
      .select("id, severity, title, status, created_at")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agent.id)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("authority_decisions")
      .select("id, action, resource, amount, allowed, decision_code, reason, created_at")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agent.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("usage_events")
      .select(
        "id, event_type, source, provider, model, tool_name, data_resource, input_tokens, output_tokens, compute_seconds, amount, status, created_at",
      )
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agent.id)
      .order("created_at", { ascending: false })
      .limit(8),
    loadLastSeenByAgent(supabase, workspaceId),
  ]);

  const policy = (policyRes.data as PolicyRow | null) ?? null;
  const incoming = (incomingRes.data as DelegationRow | null) ?? null;
  const children = (childrenRes.data as DelegationRow[] | null) ?? [];
  const alerts = (alertsRes.data as AlertRow[] | null) ?? [];
  const decisions = (decisionsRes.data as DecisionRow[] | null) ?? [];
  const events = (eventsRes.data as EventRow[] | null) ?? [];
  const lastSeenAt = lastSeen.get(agent.id) ?? null;
  const activity = classifyAgentActivity(lastSeenAt);

  const parentIds = [incoming?.parent_agent_id].filter((value): value is string => Boolean(value));
  const childIds = children.map((row) => row.child_agent_id);
  const relatedIds = Array.from(new Set([...parentIds, ...childIds]));
  const { data: relatedData } = relatedIds.length
    ? await supabase.from("agents").select("id, display_name, external_id, status").eq("workspace_id", workspaceId).in("id", relatedIds)
    : { data: [] as { id: string; display_name: string; external_id: string; status: string }[] };
  const related = new Map(
    ((relatedData as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? []).map((row) => [
      row.id,
      row,
    ]),
  );

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const usage = { tokens: 0, computeSeconds: 0, amount: 0, toolCalls: 0 };
  {
    const { data: usageRows } = await supabase
      .from("usage_events")
      .select("input_tokens, output_tokens, compute_seconds, cpu_seconds, gpu_seconds, amount, event_type")
      .eq("workspace_id", workspaceId)
      .eq("agent_id", agent.id)
      .eq("status", "allowed")
      .gte("created_at", since.toISOString())
      .limit(5000);
    for (const row of (usageRows as
      | {
          input_tokens: number | null;
          output_tokens: number | null;
          compute_seconds: number | null;
          cpu_seconds: number | null;
          gpu_seconds: number | null;
          amount: number | null;
          event_type: string;
        }[]
      | null) ?? []) {
      usage.tokens += Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
      usage.computeSeconds +=
        Number(row.compute_seconds ?? 0) + Number(row.cpu_seconds ?? 0) + Number(row.gpu_seconds ?? 0);
      usage.amount += Number(row.amount ?? 0);
      if (row.event_type === "tool_call") usage.toolCalls += 1;
    }
  }

  const effectiveExpiry = policy?.expires_at ?? null;
  const expired = isExpired(effectiveExpiry);
  const authorityState = !policy
    ? incoming
      ? { label: "Delegated", tone: "info" as Tone }
      : { label: "No authority", tone: "warning" as Tone }
    : expired
      ? { label: "Expired", tone: "danger" as Tone }
      : agent.status === "revoked"
        ? { label: "Revoked", tone: "danger" as Tone }
        : { label: "Within authority", tone: "success" as Tone };

  const pct = (used: number, limit: number | null) => (limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0);
  const spendPressure = pct(usage.amount, policy?.max_amount ?? policy?.budget_amount ?? null);
  const tokenPressure = pct(usage.tokens, policy?.max_tokens ?? null);
  const budgetPressurePct = Math.max(spendPressure, tokenPressure);
  const recentDenied = decisions.filter((d) => !d.allowed).length;
  const openAlerts = alerts.filter((a) => a.status === "open").length;
  const criticalOpen = alerts.filter((a) => a.status === "open" && (a.severity === "critical" || a.severity === "high")).length;
  const continuity = agentContinuity({
    status: agent.status,
    authorityState: !policy ? (incoming ? "delegated" : "none") : expired ? "expired" : "valid",
    openAlerts,
    criticalAlerts: criticalOpen,
    budgetPressurePct,
    recentDenied,
    lastSeenAt,
  });
  const monitorSignals = [
    { label: "Authority", ok: authorityState.tone === "success" || authorityState.tone === "info", tone: authorityState.tone, detail: policy ? `${policy.name} (v${policy.current_version})` : "No live authority grant", href: policy ? `/authority/${policy.id}/edit` : `/authority/new?agent=${agent.id}` },
    { label: "Policy & ethics boundaries", ok: Boolean(policy), tone: (policy ? "success" : "warning") as Tone, detail: policy ? `${(policy.allowed_actions ?? []).length} actions, ${(policy.allowed_resources ?? []).length} resources scoped` : "No boundaries configured", href: "/policies" },
    { label: "Budget / resources", ok: budgetPressurePct < 100, tone: (budgetPressurePct >= 100 ? "danger" : budgetPressurePct >= 85 ? "warning" : "success") as Tone, detail: budgetPressurePct > 0 ? `${budgetPressurePct}% of limit used (30d)` : "No budget pressure recorded", href: "/budgets" },
    { label: "Live monitoring feed", ok: activity.state === "live", tone: activity.tone, detail: `${activity.detail} ${decisions.length} decisions, ${events.length} usage events (recent)`, href: "/activity" },
    { label: "Alerts & audit", ok: openAlerts === 0, tone: (criticalOpen > 0 ? "danger" : openAlerts > 0 ? "warning" : "success") as Tone, detail: openAlerts > 0 ? `${openAlerts} open alert${openAlerts === 1 ? "" : "s"}` : "No open alerts", href: `/alerts?agent=${agent.id}` },
  ];
  const combinedStatus = combineSignals(monitorSignals);

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/agents" className="hover:text-slate-300">
          Agent fleet
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="truncate text-slate-400">{agent.display_name}</span>
      </nav>

      <PageHeader
        eyebrow="Agent profile"
        title={agent.display_name}
        description={agent.description ?? "No description recorded for this agent."}
        actions={
          <>
            <LiveRefresh />
            <Link href={`/verify?agent=${agent.id}`} className="btn btn-secondary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verify action
            </Link>
            <Link href={`/authority/new?agent=${agent.id}`} className="btn btn-primary">
              Grant authority
            </Link>
          </>
        }
      />

      <Panel className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]">
            <Bot className="h-5 w-5 text-slate-400" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={agent.status} />
              <Badge tone={authorityState.tone}>{authorityState.label}</Badge>
              <Badge tone={activity.tone}>{activity.label}</Badge>
              {agent.is_demo ? <DemoBadge /> : null}
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600">{agent.external_id}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {context.isAdmin ? (
            <>
              {agent.status !== "active" ? (
                <form action={setAgentStatus}>
                  <input type="hidden" name="agentId" value={agent.id} />
                  <input type="hidden" name="status" value="active" />
                  <button type="submit" className="btn btn-secondary">
                    <Play className="h-3.5 w-3.5" />
                    Activate
                  </button>
                </form>
              ) : (
                <form action={setAgentStatus}>
                  <input type="hidden" name="agentId" value={agent.id} />
                  <input type="hidden" name="status" value="paused" />
                  <button type="submit" className="btn btn-secondary">
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                </form>
              )}
              {agent.status !== "revoked" ? (
                <form action={setAgentStatus}>
                  <input type="hidden" name="agentId" value={agent.id} />
                  <input type="hidden" name="status" value="revoked" />
                  <button type="submit" className="btn btn-danger">
                    <ShieldOff className="h-3.5 w-3.5" />
                    Revoke agent
                  </button>
                </form>
              ) : null}
            </>
          ) : (
            <span className="text-[11px] text-slate-600">Read-only · ask an admin to change status</span>
          )}
        </div>
      </Panel>

      <Panel className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Combined monitoring</h2>
              <Badge tone={combinedStatus.tone}>{combinedStatus.headline}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Authority, policy/ethics boundaries, budget limits, live monitoring, and alerts checked together for this agent.
            </p>
          </div>
          <Badge tone={continuity.tone}>{continuity.label}</Badge>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {monitorSignals.map((signal) => (
            <Link key={signal.label} href={signal.href} className={`rounded-lg border p-3 transition hover:bg-white/[0.03] ${
              signal.tone === "danger" ? "border-rose-400/20 bg-rose-400/[0.04]" : signal.tone === "warning" ? "border-amber-400/20 bg-amber-400/[0.04]" : signal.tone === "success" ? "border-emerald-400/15 bg-emerald-400/[0.03]" : "border-white/[0.07] bg-white/[0.015]"
            }`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-200">{signal.label}</p>
                <span className={`h-1.5 w-1.5 rounded-full ${signal.ok ? "bg-emerald-400" : signal.tone === "danger" ? "bg-rose-400" : "bg-amber-400"}`} />
              </div>
              <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">{signal.detail}</p>
            </Link>
          ))}
        </div>
        <p className="mt-3 text-[10.5px] text-slate-600">Continuity: {continuity.detail} {recentDenied > 0 ? `Recent denials: ${recentDenied}.` : ""}</p>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          <Panel className="p-5">
            <SectionHeader
              title="Human-granted authority"
              description="Actions and resources this agent may exercise, with cumulative budgets enforced at the gateway."
              action={
                <Link href="/authority" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                  Manage
                </Link>
              }
            />

            {!policy ? (
              <div className="mt-4">
                <EmptyState
                  icon={ShieldCheck}
                  title={incoming ? "Authority inherited by delegation" : "This agent has no live authority"}
                  description={
                    incoming
                      ? "Its effective authority is the delegated scope narrowed by any direct policy. Open Delegation to inspect the chain."
                      : "An agent without a live policy cannot pass verification. Grant authority before sending actions."
                  }
                  action={
                    <Link href={`/authority/new?agent=${agent.id}`} className="btn btn-primary">
                      Grant authority
                    </Link>
                  }
                  compact
                />
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <Badge tone="accent">v{policy.current_version}</Badge>
                  <span>{policy.name}</span>
                  <span className="text-slate-700">·</span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3 w-3" />
                    {expired ? "Expired" : "Expires"} {formatDateTime(policy.expires_at)}
                  </span>
                  {policy.is_demo ? <DemoBadge /> : null}
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Allowed actions</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(policy.allowed_actions ?? []).length === 0 ? (
                        <span className="text-[11px] text-slate-600">None</span>
                      ) : (
                        (policy.allowed_actions ?? []).map((action) => (
                          <Badge key={action} tone="neutral">
                            {humanize(action)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Allowed resources</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(policy.allowed_resources ?? []).length === 0 ? (
                        <span className="text-[11px] text-slate-600">None</span>
                      ) : (
                        (policy.allowed_resources ?? []).map((resource) => (
                          <Badge key={resource} tone="neutral">
                            {humanize(resource)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
                  <Meter
                    label="Spending budget (30d)"
                    used={usage.amount}
                    limit={policy.budget_amount === null ? null : Number(policy.budget_amount)}
                    format={(value) => formatCurrency(value)}
                  />
                  <Meter
                    label="Token budget (30d)"
                    used={usage.tokens}
                    limit={policy.max_tokens === null ? null : Number(policy.max_tokens)}
                    format={(value) => formatCompact(value)}
                  />
                  <Meter
                    label="Compute budget (30d)"
                    used={usage.computeSeconds}
                    limit={policy.max_compute_seconds === null ? null : Number(policy.max_compute_seconds)}
                    format={(value) => `${formatCompact(value)}s`}
                  />
                  <Meter
                    label="Tool calls (30d)"
                    used={usage.toolCalls ?? 0}
                    limit={policy.max_tool_calls === null ? null : Number(policy.max_tool_calls)}
                    format={(value) => formatCompact(value)}
                  />
                </div>
                <p className="mt-3 text-[10px] leading-4 text-slate-600">
                  Per-action ceiling: {policy.max_amount === null ? "none" : formatCurrency(Number(policy.max_amount))}. Usage
                  covers allowed events in the last 30 days; the gateway compares this against the live budget on every call.
                </p>
              </>
            )}
          </Panel>

          <Panel className="overflow-hidden">
            <div className="p-5">
              <SectionHeader
                title="Recent authority decisions"
                description="Deterministic outcomes recorded for this agent."
                action={
                  <Link href={`/audit?agent=${agent.id}`} className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                    Audit centre
                  </Link>
                }
              />
            </div>
            {decisions.length === 0 ? (
              <div className="px-5 pb-5">
                <EmptyState
                  icon={Activity}
                  title="No decisions recorded"
                  description="Run a verification to produce the first auditable authorization decision."
                  action={
                    <Link href={`/verify?agent=${agent.id}`} className="btn btn-secondary">
                      Verify an action
                    </Link>
                  }
                  compact
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="data">
                  <thead>
                    <tr>
                      <th className={thClass}>Outcome</th>
                      <th className={thClass}>Action</th>
                      <th className={thClass}>Resource</th>
                      <th className={thClass}>Reason</th>
                      <th className={thClass}>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {decisions.map((decision) => (
                      <tr key={decision.id}>
                        <td className={tdClass}>
                          <Badge tone={decision.allowed ? "success" : "danger"}>
                            {decision.allowed ? "Allowed" : "Denied"}
                          </Badge>
                          <p className="mt-1 font-mono text-[9.5px] text-slate-600">{decision.decision_code}</p>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[12px]">{humanize(decision.action)}</span>
                          {decision.amount !== null ? (
                            <p className="text-[10px] text-slate-600">{formatCurrency(Number(decision.amount))}</p>
                          ) : null}
                        </td>
                        <td className={tdClass}>
                          <span className="text-[12px] text-slate-400">{humanize(decision.resource)}</span>
                        </td>
                        <td className={tdClass}>
                          <span className="line-clamp-2 max-w-xs text-[11px] text-slate-500">{decision.reason}</span>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[11px] text-slate-600">{formatRelative(decision.created_at)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel className="overflow-hidden">
            <div className="p-5">
              <SectionHeader
                title="Resource events"
                description="Normalized telemetry attributed to this agent, with its source labelled."
                action={
                  <Link href="/resources" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                    Resource overview
                  </Link>
                }
              />
            </div>
            {events.length === 0 ? (
              <div className="px-5 pb-5">
                <EmptyState
                  icon={Cpu}
                  title="No resource events"
                  description="Usage submitted through the gateway will be attributed to this agent and charged against its budgets."
                  compact
                />
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {events.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] text-slate-300">
                        <EventSummary event={event} />
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-600">
                        {humanize(event.event_type)} · {event.provider ?? "gateway"}
                        {event.status === "blocked" ? " · blocked" : ""}
                      </p>
                    </div>
                    <Badge tone={SOURCE_TONE[event.source] ?? "muted"}>{event.source}</Badge>
                    <span className="text-[10px] text-slate-600">{formatRelative(event.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel className="p-5">
            <SectionHeader
              title="Delegation"
              description="Parent and delegated children."
              action={
                <Link href="/delegation" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                  Graph
                </Link>
              }
            />
            <div className="mt-4 space-y-3">
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Delegated from</p>
                {incoming ? (
                  <div className="mt-1.5">
                    <Link
                      href={`/agents/${incoming.parent_agent_id}`}
                      className="text-[12.5px] font-medium text-slate-200 hover:text-cyan-200"
                    >
                      {related.get(incoming.parent_agent_id)?.display_name ?? "Unknown parent"}
                    </Link>
                    <p className="mt-1 text-[10.5px] text-slate-600">
                      {(incoming.delegated_actions ?? []).length} actions ·{" "}
                      {incoming.expires_at ? `expires ${formatDateTime(incoming.expires_at)}` : "no expiry"}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[11px] text-slate-600">Root authority — not delegated.</p>
                )}
              </div>

              <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                  Delegates to ({children.length})
                </p>
                {children.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-slate-600">No children.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {children.map((child) => (
                      <li key={child.id}>
                        <Link
                          href={`/agents/${child.child_agent_id}`}
                          className="flex items-center justify-between gap-2 text-[12px] text-slate-300 hover:text-cyan-200"
                        >
                          <span className="truncate">
                            {related.get(child.child_agent_id)?.display_name ?? "Unknown agent"}
                          </span>
                          <GitBranch className="h-3 w-3 shrink-0 text-slate-600" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <Link href={`/delegation/new?parent=${agent.id}`} className="btn btn-secondary mt-4 w-full">
              <GitBranch className="h-3.5 w-3.5" />
              Create delegation
            </Link>
          </Panel>

          <Panel className="p-5">
            <SectionHeader
              title="Human preferences"
              description="Applied only after authority, policy and budget checks pass. Preferences can tighten controls; they never grant authority or skip a check."
            />
            <form action={saveAgentPreferences} className="mt-4 space-y-3">
              <input type="hidden" name="agentId" value={agent.id} />
              <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <input
                  type="checkbox"
                  name="requireApprovalForComplex"
                  defaultChecked={requireApprovalForComplex}
                  disabled={!context.isAdmin}
                  className="mt-0.5 h-3.5 w-3.5 accent-cyan-300"
                />
                <span>
                  <span className="block text-[12px] font-medium text-slate-200">Require approval for complex actions</span>
                  <span className="mt-0.5 block text-[10.5px] leading-4 text-slate-500">
                    Even low-value complex actions wait for a human decision.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <input
                  type="checkbox"
                  name="notifyOnSimple"
                  defaultChecked={notifyOnSimple}
                  disabled={!context.isAdmin}
                  className="mt-0.5 h-3.5 w-3.5 accent-cyan-300"
                />
                <span>
                  <span className="block text-[12px] font-medium text-slate-200">Notify me on simple actions</span>
                  <span className="mt-0.5 block text-[10.5px] leading-4 text-slate-500">
                    Allowed simple actions still raise an informational alert.
                  </span>
                </span>
              </label>
              <label className="block rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <span className="block text-[12px] font-medium text-slate-200">Automatic execution ceiling</span>
                <span className="mt-0.5 block text-[10.5px] leading-4 text-slate-500">
                  Optional softer limit. Never raises the authority ceiling; above it needs approval.
                </span>
                <input
                  type="number"
                  name="maxAutoAmount"
                  min="0"
                  step="any"
                  defaultValue={maxAutoAmount ?? ""}
                  disabled={!context.isAdmin}
                  placeholder="No preference"
                  className="mt-2 w-full rounded-md border border-white/10 bg-black/20 px-2.5 py-1.5 text-[12px] text-slate-200 placeholder:text-slate-600 focus:border-cyan-300/40 focus:outline-none"
                />
              </label>
              {context.isAdmin ? (
                <button type="submit" className="btn btn-secondary w-full">
                  Save preferences
                </button>
              ) : null}
            </form>
          </Panel>

          <Panel className="p-5">
            <SectionHeader
              title="Open alerts"
              description="Authority and resource signals for this agent."
              action={
                <Link href={`/alerts?agent=${agent.id}`} className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                  All
                </Link>
              }
            />
            {alerts.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 text-[11.5px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                No open alerts for this agent.
              </div>
            ) : (
              <ul className="mt-4 space-y-2">
                {alerts.map((alert) => (
                  <li key={alert.id}>
                    <Link
                      href={`/alerts?focus=${alert.id}`}
                      className="block rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 hover:border-white/[0.13]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={SEVERITY_TONE[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
                        <span className="text-[10px] text-slate-600">{formatRelative(alert.created_at)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[12px] text-slate-300">{alert.title}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel className="p-5">
            <SectionHeader title="Accountability" description="Recorded identity facts." />
            <dl className="mt-4 space-y-2 text-[11.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Registered</dt>
                <dd className="text-slate-400">{formatDateTime(agent.created_at)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Last updated</dt>
                <dd className="text-slate-400">{formatRelative(agent.updated_at)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Agent id</dt>
                <dd className="truncate font-mono text-[10px] text-slate-500">{agent.id}</dd>
              </div>
            </dl>
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <Link href="/settings" className="flex items-center gap-2 text-[11.5px] text-slate-400 hover:text-cyan-200">
                <KeyRound className="h-3.5 w-3.5" />
                Issue a gateway API key
              </Link>
              <Link href="/integrations" className="mt-2 flex items-center gap-2 text-[11.5px] text-slate-400 hover:text-cyan-200">
                <ArrowLeft className="h-3.5 w-3.5 rotate-180" />
                Connect a telemetry source
              </Link>
            </div>
          </Panel>

          {alerts.some((alert) => alert.severity === "critical") ? (
            <div className={cx("flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] p-3 text-[11px] text-rose-200")}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Critical alerts are open for this agent. Investigate before reactivating or expanding its authority.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
