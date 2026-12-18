import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Circle,
  CircleDollarSign,
  Cpu,
  Database,
  GitBranch,
  KeyRound,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { loadUsageEvents, summarise } from "@/lib/app/resources";
import { formatCompact, formatCurrency, formatRelative, humanize, isExpired } from "@/lib/app/format";
import { agentContinuity } from "@/lib/app/monitoring";
import { loadLastSeenByAgent, workspaceSignals } from "@/lib/app/monitoring-data";
import { LiveRefresh } from "@/components/live-refresh";
import { Badge, DemoBadge, EmptyState, PageHeader, Panel, ProgressBar, StatCard, tdClass, thClass, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Overview · Remit" };

type AgentRow = { id: string; display_name: string; status: string; external_id: string; is_demo: boolean };
type PolicyRow = {
  id: string;
  agent_id: string;
  expires_at: string;
  revoked_at: string | null;
  max_amount: number | null;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
};
type DelegationRow = { id: string; child_agent_id: string; expires_at: string | null; revoked_at: string | null };
type AlertRow = {
  id: string;
  agent_id: string | null;
  severity: string;
  category: string;
  title: string;
  status: string;
  created_at: string;
  agents: { display_name: string } | { display_name: string }[] | null;
};
type DecisionRow = {
  id: string;
  agent_id: string | null;
  action: string;
  resource: string;
  allowed: boolean;
  decision_code: string;
  created_at: string;
  agents: { display_name: string } | { display_name: string }[] | null;
};
type EventRow = {
  id: string;
  event_type: string;
  status: string;
  amount: number | null;
  provider: string | null;
  tool_name: string | null;
  data_resource: string | null;
  created_at: string;
  agents: { display_name: string } | { display_name: string }[] | null;
};

const SEVERITY_TONE: Record<string, Tone> = {
  critical: "danger",
  high: "warning",
  medium: "info",
  low: "neutral",
  info: "muted",
};

function relationName(value: { display_name: string } | { display_name: string }[] | null): string {
  if (!value) return "Unknown agent";
  const agent = Array.isArray(value) ? value[0] : value;
  return agent?.display_name ?? "Unknown agent";
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default async function OverviewPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [agentsRes, policiesRes, delegationsRes, alertsRes, decisionsRes, eventsRes, decisionCountRes, telemetryCountRes] =
    await Promise.all([
      supabase
        .from("agents")
        .select("id, display_name, status, external_id, is_demo")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true }),
      supabase
        .from("authority_policies")
        .select("id, agent_id, expires_at, revoked_at, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls")
        .eq("workspace_id", workspaceId)
        .is("revoked_at", null),
      supabase
        .from("agent_delegations")
        .select("id, child_agent_id, expires_at, revoked_at")
        .eq("workspace_id", workspaceId)
        .is("revoked_at", null),
      supabase
        .from("alerts")
        .select("id, agent_id, severity, category, title, status, created_at, agents ( display_name )")
        .eq("workspace_id", workspaceId)
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("authority_decisions")
        .select("id, agent_id, action, resource, allowed, decision_code, created_at, agents ( display_name )")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("usage_events")
        .select("id, event_type, status, amount, provider, tool_name, data_resource, created_at, agents ( display_name )")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("authority_decisions")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("usage_events")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
    ]);

  const agents = (agentsRes.data as AgentRow[] | null) ?? [];
  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const delegations = (delegationsRes.data as DelegationRow[] | null) ?? [];
  const alerts = (alertsRes.data as AlertRow[] | null) ?? [];
  const decisions = (decisionsRes.data as DecisionRow[] | null) ?? [];
  const events = (eventsRes.data as EventRow[] | null) ?? [];

  const usageSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [openAlertsRes, criticalAlertsRes, resourceRows, allOpenAlertsRes, denialRowsRes, lastSeen] = await Promise.all([
    supabase.from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("status", "open"),
    supabase
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "open")
      .eq("severity", "critical"),
    loadUsageEvents(supabase, workspaceId, usageSince),
    supabase.from("alerts").select("agent_id, severity").eq("workspace_id", workspaceId).eq("status", "open"),
    supabase
      .from("authority_decisions")
      .select("agent_id")
      .eq("workspace_id", workspaceId)
      .eq("allowed", false)
      .gte("created_at", usageSince.toISOString()),
    loadLastSeenByAgent(supabase, workspaceId),
  ]);

  const openAlertCount = openAlertsRes.count ?? 0;
  const criticalAlertCount = criticalAlertsRes.count ?? 0;
  const decisionCount = decisionCountRes.count ?? 0;
  const telemetryCount = telemetryCountRes.count ?? 0;
  const resourceTotals = summarise(resourceRows, new Map()).totals;
  const activePoliciesForBudget = policies.filter((policy) => !isExpired(policy.expires_at));
  const sumLimit = (vals: (number | null | undefined)[]) => { const n = vals.filter((v): v is number => typeof v === "number" && v > 0); return n.length ? n.reduce((a,b)=>a+b,0) : null; };
  const spendLimit = sumLimit(activePoliciesForBudget.map((p) => p.budget_amount ?? p.max_amount));
  const tokenLimit = sumLimit(activePoliciesForBudget.map((p) => p.max_tokens));
  const computeLimit = sumLimit(activePoliciesForBudget.map((p) => p.max_compute_seconds));
  const toolLimit = sumLimit(activePoliciesForBudget.map((p) => p.max_tool_calls));
  const pctOf = (used: number, limit: number | null) => (limit && limit > 0 ? Math.round((used / limit) * 100) : 0);
  const budgetPressurePct = Math.max(
    pctOf(resourceTotals.amount, spendLimit),
    pctOf(resourceTotals.tokens, tokenLimit),
    pctOf(resourceTotals.computeSeconds, computeLimit),
    pctOf(resourceTotals.toolCalls, toolLimit),
  );

  const alertAgentIds = new Set(alerts.map((alert) => alert.agent_id).filter((id): id is string => Boolean(id)));

  const activePolicies = policies.filter((policy) => !isExpired(policy.expires_at));
  const validDelegations = delegations.filter((delegation) => !delegation.expires_at || !isExpired(delegation.expires_at));
  const policyAgentIds = new Set(activePolicies.map((policy) => policy.agent_id));
  const delegatedChildIds = new Set(validDelegations.map((delegation) => delegation.child_agent_id));

  let healthy = 0;
  let needsAuthority = 0;
  let inactive = 0;
  let restricted = 0;
  const warningAgentIds = new Set<string>();

  for (const agent of agents) {
    if (agent.status === "revoked") {
      restricted += 1;
      continue;
    }
    if (agent.status === "paused") {
      inactive += 1;
      continue;
    }
    const hasAuthority = policyAgentIds.has(agent.id) || delegatedChildIds.has(agent.id);
    if (!hasAuthority) {
      needsAuthority += 1;
      warningAgentIds.add(agent.id);
    } else if (alertAgentIds.has(agent.id)) {
      warningAgentIds.add(agent.id);
    } else {
      healthy += 1;
    }
  }

  const warningAgents = warningAgentIds.size;
  const activeAgents = agents.filter((agent) => agent.status === "active").length;

  const status =
    criticalAlertCount > 0
      ? { tone: "danger" as Tone, label: "Attention required", detail: `${criticalAlertCount} critical alert${criticalAlertCount === 1 ? "" : "s"} open` }
      : openAlertCount > 0
        ? { tone: "warning" as Tone, label: "Review needed", detail: `${openAlertCount} open alert${openAlertCount === 1 ? "" : "s"}` }
        : agents.length === 0
          ? { tone: "muted" as Tone, label: "Setup incomplete", detail: "No agents registered" }
          : { tone: "success" as Tone, label: "Operating normally", detail: "No open alerts" };

  const recent = [
    ...decisions.map((decision) => ({
      id: `decision-${decision.id}`,
      kind: "decision" as const,
      eventType: null as string | null,
      title: `${decision.allowed ? "Authorized" : "Denied"} ${humanize(decision.action)}`,
      meta: `${relationName(decision.agents)} · ${decision.resource}`,
      createdAt: decision.created_at,
      allowed: decision.allowed,
    })),
    ...events.map((event) => ({
      id: `event-${event.id}`,
      kind: "event" as const,
      eventType: event.event_type,
      title: humanize(event.event_type),
      meta: [relationName(event.agents), event.provider, event.tool_name ?? event.data_resource]
        .filter(Boolean)
        .join(" · "),
      createdAt: event.created_at,
      allowed: event.status !== "blocked",
    })),
  ]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 6);

  const showSetup = agents.length === 0;

  const setupSteps = [
    { label: "Workspace created", done: true, href: "/settings", action: "Review settings" },
    { label: "Agent registered", done: agents.length > 0, href: "/agents/new", action: "Register agent" },
    { label: "Authority granted", done: activePolicies.length > 0, href: "/authority/new", action: "Grant authority" },
    { label: "Action verified", done: decisionCount > 0, href: "/verify", action: "Verify action" },
    { label: "Usage recorded", done: telemetryCount > 0, href: "/integrations", action: "Connect ingestion" },
  ];
  const setupCompleted = setupSteps.filter((step) => step.done).length;
  const setupPct = Math.round((setupCompleted / setupSteps.length) * 100);
  const nextSetup = setupSteps.find((step) => !step.done) ?? null;
  const showProgress = !showSetup && setupCompleted < setupSteps.length;

  const recentDeniedByAgent = new Map<string, number>();
  for (const row of (denialRowsRes.data as { agent_id: string | null }[] | null) ?? []) {
    if (row.agent_id) recentDeniedByAgent.set(row.agent_id, (recentDeniedByAgent.get(row.agent_id) ?? 0) + 1);
  }
  const policiesByAgent = new Map(activePolicies.map((p) => [p.agent_id, p]));
  const alertsByAgent = new Map<string, { open: number; critical: number }>();
  for (const a of (allOpenAlertsRes.data as { agent_id: string | null; severity: string }[] | null) ?? []) {
    if (!a.agent_id) continue;
    const counts = alertsByAgent.get(a.agent_id) ?? { open: 0, critical: 0 };
    counts.open += 1;
    if (a.severity === "critical" || a.severity === "high") counts.critical += 1;
    alertsByAgent.set(a.agent_id, counts);
  }

  const consumptionByAgent = new Map<string, { amount: number; tokens: number; computeSeconds: number; toolCalls: number }>();
  for (const row of resourceRows) {
    if (!row.agent_id || row.status !== "allowed") continue;
    const entry = consumptionByAgent.get(row.agent_id) ?? { amount: 0, tokens: 0, computeSeconds: 0, toolCalls: 0 };
    entry.amount += Number(row.amount ?? 0);
    entry.tokens += Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
    entry.computeSeconds += Number(row.compute_seconds ?? 0);
    if (row.event_type === "tool_call") entry.toolCalls += 1;
    consumptionByAgent.set(row.agent_id, entry);
  }
  const agentPressure = (agentId: string): number => {
    const policy = policiesByAgent.get(agentId);
    const used = consumptionByAgent.get(agentId);
    if (!policy || !used) return 0;
    return Math.max(
      pctOf(used.amount, policy.budget_amount ?? policy.max_amount),
      pctOf(used.tokens, policy.max_tokens),
      pctOf(used.computeSeconds, policy.max_compute_seconds),
      pctOf(used.toolCalls, policy.max_tool_calls),
    );
  };

  const agentMonitor = agents.map((agent) => {
    const policy = policiesByAgent.get(agent.id);
    const counts = alertsByAgent.get(agent.id) ?? { open: 0, critical: 0 };
    const continuity = agentContinuity({
      status: agent.status,
      authorityState: policy ? "valid" : "none",
      openAlerts: counts.open,
      criticalAlerts: counts.critical,
      budgetPressurePct: agentPressure(agent.id),
      recentDenied: recentDeniedByAgent.get(agent.id) ?? 0,
      lastSeenAt: lastSeen.get(agent.id) ?? null,
    });
    return { agent, policy, continuity, openAlerts: counts.open, recentDenied: recentDeniedByAgent.get(agent.id) ?? 0 };
  });

  const { signals: monitorSignals, combined: combinedStatus } = workspaceSignals({
    agents,
    activePolicyAgentIds: policyAgentIds,
    activePolicyCount: activePolicies.length,
    decisionCount,
    telemetryCount,
    openAlertCount,
    criticalAlertCount,
    budgetPressurePct,
    lastSeen,
  });

  const quickActions = [
    { label: "Connect agent (auto-monitor)", href: "/integrations", icon: Activity },
    { label: "Register agent", href: "/agents/new", icon: Bot },
    { label: "Grant authority", href: "/authority/new", icon: ShieldCheck },
    { label: "Issue agent key", href: "/settings", icon: KeyRound },
    { label: "Review alerts", href: "/alerts", icon: ShieldAlert },
    { label: "Manual check", href: "/verify", icon: ScanSearch },
  ];

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Authority monitor"
        title={`${greeting()}, ${context.workspace.name}`}
        description="Continuous monitoring of agent authority, policy/ethics boundaries, and resource use. Connect an agent to monitor it automatically."
        actions={
          <>
            <LiveRefresh />
            <span className="hidden text-[11px] text-slate-600 sm:inline">
              {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            </span>
            <Link href={showSetup ? "/agents/new" : "/integrations"} className="btn btn-primary">
              {showSetup ? "Register first agent" : "Connect agent"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      <Panel className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            className={
              status.tone === "danger"
                ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-400/[0.08]"
                : status.tone === "warning"
                  ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/[0.08]"
                  : status.tone === "success"
                    ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-400/[0.08]"
                    : "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03]"
            }
          >
            {status.tone === "success" ? (
              <ShieldCheck className="h-4 w-4 text-emerald-200" />
            ) : status.tone === "muted" ? (
              <Bot className="h-4 w-4 text-slate-400" />
            ) : (
              <ShieldAlert className={`h-4 w-4 ${status.tone === "danger" ? "text-rose-200" : "text-amber-200"}`} />
            )}
          </span>
          <div>
            <p className="text-sm font-medium text-white">{status.label}</p>
            <p className="text-xs text-slate-500">{status.detail}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <Badge tone={status.tone}>{activeAgents} active agents</Badge>
          <Badge tone="neutral">{activePolicies.length} live policies</Badge>
          {events.some((event) => event.status !== "blocked") ? <Badge tone="muted">Telemetry connected</Badge> : null}
          {agents.some((agent) => agent.is_demo) ? <DemoBadge /> : null}
        </div>
      </Panel>

      <Panel className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Combined monitoring checks</h2>
              <Badge tone={combinedStatus.tone}>{combinedStatus.headline}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Authority, policy/ethics boundaries, budgets, live decisions, and alerts are evaluated together. A green status means the checks agree; any failing check is surfaced.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <Link href="/activity" className="text-cyan-200 hover:text-cyan-100">Live monitor</Link>
            <span className="text-slate-700">·</span>
            <Link href="/alerts" className="text-cyan-200 hover:text-cyan-100">Alerts</Link>
            <span className="text-slate-700">·</span>
            <Link href="/audit" className="text-cyan-200 hover:text-cyan-100">Audit</Link>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {monitorSignals.map((signal) => (
            <Link
              key={signal.label}
              href={signal.href}
              className={`rounded-lg border p-3 transition hover:bg-white/[0.03] ${
                signal.tone === "danger"
                  ? "border-rose-400/20 bg-rose-400/[0.04]"
                  : signal.tone === "warning"
                    ? "border-amber-400/20 bg-amber-400/[0.04]"
                    : signal.tone === "success"
                      ? "border-emerald-400/15 bg-emerald-400/[0.03]"
                      : "border-white/[0.07] bg-white/[0.015]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-200">{signal.label}</p>
                <span className={`h-1.5 w-1.5 rounded-full ${signal.ok ? "bg-emerald-400" : signal.tone === "danger" ? "bg-rose-400" : "bg-amber-400"}`} />
              </div>
              <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">{signal.detail}</p>
            </Link>
          ))}
        </div>

        {agentMonitor.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Authority</th>
                  <th className={thClass}>Policy / ethics</th>
                  <th className={thClass}>Alerts</th>
                  <th className={thClass}>Recent denials</th>
                  <th className={thClass}>Combined status</th>
                </tr>
              </thead>
              <tbody>
                {agentMonitor.slice(0, 6).map(({ agent, policy, continuity, openAlerts, recentDenied }) => (
                  <tr key={agent.id}>
                    <td className={tdClass}>
                      <Link href={`/agents/${agent.id}`} className="font-medium text-slate-200 hover:text-white">{agent.display_name}</Link>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-600">{agent.external_id}</p>
                    </td>
                    <td className={tdClass}>
                      <Badge tone={policy ? "success" : "warning"}>{policy ? "Grant active" : "No authority"}</Badge>
                    </td>
                    <td className={tdClass}>
                      <Badge tone={policy ? "success" : "muted"}>{policy ? "Boundaries set" : "No policy"}</Badge>
                    </td>
                    <td className={tdClass}><span className="text-[11px] text-slate-300">{openAlerts}</span></td>
                    <td className={tdClass}><span className={`text-[11px] ${recentDenied > 0 ? "text-amber-200" : "text-slate-400"}`}>{recentDenied}</span></td>
                    <td className={tdClass}>
                      <Badge tone={continuity.tone}>{continuity.label}</Badge>
                      <p className="mt-1 max-w-xs text-[10px] text-slate-600">{continuity.detail}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {showProgress && nextSetup ? (
        <Panel className="p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-cyan-200" />
                <h2 className="text-sm font-semibold text-white">Finish workspace setup</h2>
                <Badge tone="accent">
                  {setupCompleted}/{setupSteps.length}
                </Badge>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Next: {nextSetup.label.toLowerCase()}. Setup is skippable — every module is available from the sidebar.
              </p>
              <div className="mt-3 max-w-md">
                <ProgressBar value={setupPct} tone={setupPct === 100 ? "success" : "accent"} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/onboarding" className="btn btn-primary">
                Continue setup
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href={nextSetup.href} className="btn btn-secondary">
                {nextSetup.action}
              </Link>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {setupSteps.map((step) => (
              <li
                key={step.label}
                className={
                  step.done
                    ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2.5 py-1 text-[10px] text-emerald-200"
                    : "inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-slate-500"
                }
              >
                {step.done ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                {step.label}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {showSetup ? (
        <Panel className="p-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 className="text-lg font-semibold text-white">Connect your first governed agent</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Remit verifies that agent actions stay within human-granted authority and attributes
                resources to that same authority. Start with three steps.
              </p>
              <ol className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
                {[
                  { step: "1", title: "Register an agent", href: "/agents/new" },
                  { step: "2", title: "Grant authority", href: "/authority/new" },
                  { step: "3", title: "Run a verification", href: "/verify" },
                ].map((item) => (
                  <li key={item.step}>
                    <Link
                      href={item.href}
                      className="group flex h-full flex-col gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 transition hover:border-cyan-300/25 hover:bg-cyan-300/[0.03]"
                    >
                      <span className="text-[10px] font-semibold tracking-[0.16em] text-cyan-200">STEP {item.step}</span>
                      <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-slate-200">
                        {item.title}
                        <ArrowRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-cyan-200" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-black/20 p-5 lg:w-72">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Or explore first</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Load a labelled demo workspace from Settings to see authority, budgets and alerts in context.
              </p>
              <Link href="/onboarding" className="btn btn-secondary mt-4 w-full">
                Open guided setup
              </Link>
              <Link href="/settings" className="btn btn-ghost mt-2 w-full">
                Settings
              </Link>
            </div>
          </div>
        </Panel>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active agents" value={activeAgents} note={`${agents.length} registered`} icon={Bot} href="/agents" />
        <StatCard
          label="Authority continuity"
          value={healthy}
          note={`${healthy} of ${activeAgents} active agents in bounds`}
          icon={ShieldCheck}
          href="/agents"
          tone="success"
        />
        <StatCard
          label="Needs attention"
          value={openAlertCount}
          note={warningAgents > 0 ? `${warningAgents} agent signal${warningAgents === 1 ? "" : "s"}` : "No open issues"}
          icon={AlertTriangle}
          href="/alerts"
          tone={openAlertCount > 0 ? "warning" : "neutral"}
        />
        <StatCard
          label="Critical alerts"
          value={criticalAlertCount}
          note={criticalAlertCount > 0 ? "Investigate immediately" : "None open"}
          icon={ShieldAlert}
          href="/alerts?severity=critical"
          tone={criticalAlertCount > 0 ? "danger" : "neutral"}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <Panel className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Agent environment</h2>
              <p className="mt-1 text-xs text-slate-500">How agents are standing against their current authority.</p>
            </div>
            <Link href="/agents" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
              Agent fleet
            </Link>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <StatusRow
              label="Healthy"
              value={healthy}
              tone="success"
              detail="Active and within valid authority"
            />
            <StatusRow
              label="Needs review"
              value={Math.max(warningAgents, 0)}
              tone="warning"
              detail={`${needsAuthority} without authority · open alerts`}
            />
            <StatusRow
              label="Restricted / revoked"
              value={restricted}
              tone="danger"
              detail="Revoked agents cannot act"
            />
            <StatusRow label="Inactive" value={inactive} tone="muted" detail="Paused by an operator" />
          </div>

          <div className="mt-5 grid gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-3">
            <MiniStat icon={ShieldCheck} label="Live policies" value={activePolicies.length} href="/authority" />
            <MiniStat icon={GitBranch} label="Delegations" value={validDelegations.length} href="/delegation" />
            <MiniStat
              icon={Activity}
              label="Decisions (recent)"
              value={decisions.length}
              href="/audit"
            />
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">What needs attention</h2>
              <p className="mt-1 text-xs text-slate-500">Open alerts ranked by recency.</p>
            </div>
            <Link href="/alerts" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
              All alerts
            </Link>
          </div>

          {alerts.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Nothing needs attention"
              description="Open alerts from authority violations and resource overruns will appear here."
              compact
            />
          ) : (
            <ul className="mt-4 space-y-2">
              {alerts.map((alert) => (
                <li key={alert.id}>
                  <Link
                    href={`/alerts?focus=${alert.id}`}
                    className="group block rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 transition hover:border-white/[0.13] hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={SEVERITY_TONE[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
                      <span className="text-[10px] text-slate-600">{formatRelative(alert.created_at)}</span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-[12.5px] font-medium leading-5 text-slate-200 group-hover:text-white">
                      {alert.title}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">{relationName(alert.agents)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <Panel className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Resource consumption</h2>
              <p className="mt-1 text-xs text-slate-500">
                Recorded telemetry over the last 30 days. An empty panel means no events were received.
              </p>
            </div>
            <Link href="/resources" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
              Resource intelligence
            </Link>
          </div>

          {resourceTotals.events === 0 ? (
            <EmptyState
              icon={Cpu}
              title="No resource telemetry recorded yet"
              description="Send normalized usage events through the authenticated gateway to attribute spend, tokens, compute and tool calls to an agent."
              compact
              action={
                <Link href="/integrations" className="btn btn-secondary">
                  How ingestion works
                </Link>
              }
            />
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <ResourceStat
                icon={CircleDollarSign}
                label="Spend"
                value={formatCurrency(resourceTotals.amount)}
                note={`${resourceTotals.events} events`}
                href="/resources/financial"
              />
              <ResourceStat
                icon={BrainCircuit}
                label="Tokens"
                value={formatCompact(resourceTotals.tokens)}
                note="input + output"
                href="/resources/tokens"
              />
              <ResourceStat
                icon={Cpu}
                label="Compute"
                value={`${formatCompact(resourceTotals.computeSeconds)}s`}
                note="cpu + gpu + wall clock"
                href="/resources/compute"
              />
              <ResourceStat
                icon={Wrench}
                label="Tool calls"
                value={formatCompact(resourceTotals.toolCalls)}
                note="recorded invocations"
                href="/resources/tools"
              />
            </div>
          )}
        </Panel>

        <Panel className="p-5">
          <h2 className="text-sm font-semibold text-white">Quick actions</h2>
          <p className="mt-1 text-xs text-slate-500">Jump straight into the operating workflow.</p>
          <div className="mt-4 grid gap-1.5">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.015] px-3 py-2 text-[11.5px] text-slate-300 transition hover:border-cyan-300/20 hover:bg-cyan-300/[0.02] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-slate-500 group-hover:text-cyan-200" />
                    {action.label}
                  </span>
                  <ArrowRight className="h-3 w-3 text-slate-700 group-hover:text-cyan-200" />
                </Link>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Live activity feed</h2>
            <p className="mt-1 text-xs text-slate-500">Authority/policy decisions and resource events reported by connected agents (or manual checks).</p>
          </div>
          <Link href="/audit" className="text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
            Audit centre
          </Link>
        </div>

        {recent.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No activity recorded yet"
            description="Register an agent, grant authority, then run a verification or send a telemetry event."
            compact
          />
        ) : (
          <ul className="mt-4 divide-y divide-white/[0.05]">
            {recent.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <span
                  className={
                    item.allowed
                      ? "flex h-7 w-7 items-center justify-center rounded-md border border-emerald-400/20 bg-emerald-400/[0.06]"
                      : "flex h-7 w-7 items-center justify-center rounded-md border border-rose-400/20 bg-rose-400/[0.06]"
                  }
                >
                  {item.kind === "decision" ? (
                    item.allowed ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-200" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-200" />
                    )
                  ) : item.eventType === "token_usage" ? (
                    <BrainCircuit className="h-3.5 w-3.5 text-slate-400" />
                  ) : item.eventType === "financial" ? (
                    <CircleDollarSign className="h-3.5 w-3.5 text-slate-400" />
                  ) : item.eventType === "compute_usage" ? (
                    <Cpu className="h-3.5 w-3.5 text-slate-400" />
                  ) : item.eventType === "tool_call" ? (
                    <Wrench className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <Database className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-slate-200">{item.title}</p>
                  <p className="truncate text-[11px] text-slate-600">{item.meta}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-600">{formatRelative(item.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function StatusRow({ label, value, tone, detail }: { label: string; value: number; tone: Tone; detail: string }) {
  const dot =
    tone === "success"
      ? "bg-emerald-400"
      : tone === "warning"
        ? "bg-amber-400"
        : tone === "danger"
          ? "bg-rose-400"
          : "bg-slate-600";
  return (
    <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-medium text-slate-300">
          <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
          {label}
        </span>
        <span className="text-sm font-semibold text-white">{value}</span>
      </div>
      <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">{detail}</p>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: typeof ShieldCheck;
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link href={href} className="group flex items-center gap-2.5">
      <Icon className="h-3.5 w-3.5 text-slate-500" />
      <span className="text-[11px] text-slate-500 group-hover:text-slate-300">{label}</span>
      <span className="ml-auto text-sm font-semibold text-slate-200">{value}</span>
    </Link>
  );
}

function ResourceStat({
  icon: Icon,
  label,
  value,
  note,
  href,
}: {
  icon: typeof CircleDollarSign;
  label: string;
  value: string;
  note: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 transition hover:border-cyan-300/20 hover:bg-cyan-300/[0.015]"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[10.5px] text-slate-500">
          <Icon className="h-3 w-3" />
          {label}
        </span>
        <ArrowRight className="h-3 w-3 text-slate-700 group-hover:text-cyan-200" />
      </div>
      <p className="mt-1.5 text-lg font-semibold tabular-nums text-slate-100">{value}</p>
      <p className="mt-0.5 text-[10px] text-slate-600">{note}</p>
    </Link>
  );
}
