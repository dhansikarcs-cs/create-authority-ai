import type { Metadata } from "next";
import Link from "next/link";
import { Activity, Bot, ShieldCheck, ShieldAlert } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { formatCompact, formatCurrency, formatDateTime, formatRelative, humanize, isExpired } from "@/lib/app/format";
import { loadUsageEvents, summarise } from "@/lib/app/resources";
import { loadLastSeenByAgent, workspaceSignals } from "@/lib/app/monitoring-data";

export const metadata: Metadata = { title: "Live monitor · Remit" };

type DecisionRow = {
  id: string;
  action: string;
  resource: string;
  allowed: boolean;
  decision_code: string;
  created_at: string;
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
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
  agent_id: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function nameOf(value: { display_name: string } | { display_name: string }[] | null): string | null {
  if (!value) return null;
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? null;
}

type Row = {
  id: string;
  kind: "decision" | "event";
  title: string;
  detail: string;
  agentId: string | null;
  agentName: string | null;
  createdAt: string;
  status: "allowed" | "denied" | "blocked";
  source: string;
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string; type?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const agentFilter = params.agent ?? "all";
  const typeFilter = params.type ?? "all";

  let decisionsQuery = supabase
    .from("authority_decisions")
    .select("id, action, resource, allowed, decision_code, created_at, agent_id, agents ( display_name )")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (agentFilter !== "all") decisionsQuery = decisionsQuery.eq("agent_id", agentFilter);

  let eventsQuery = supabase
    .from("usage_events")
    .select(
      "id, event_type, source, provider, model, tool_name, data_resource, input_tokens, output_tokens, compute_seconds, amount, status, created_at, agent_id, agents ( display_name )",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(150);
  if (agentFilter !== "all") eventsQuery = eventsQuery.eq("agent_id", agentFilter);
  if (typeFilter !== "all" && typeFilter !== "decisions") {
    eventsQuery = eventsQuery.eq("event_type", typeFilter);
  }

  const usageSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [decisionsRes, eventsRes, agentsRes, policiesRes, openAlertsRes, criticalAlertsRes, decisionCountRes, telemetryCountRes, lastSeen, resourceRows] =
    await Promise.all([
      typeFilter !== "all" && typeFilter !== "decisions" ? Promise.resolve({ data: [] as DecisionRow[] }) : decisionsQuery,
      typeFilter === "decisions" ? Promise.resolve({ data: [] as EventRow[] }) : eventsQuery,
      supabase
        .from("agents")
        .select("id, display_name, status")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true }),
      supabase
        .from("authority_policies")
        .select("agent_id, expires_at, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls")
        .eq("workspace_id", workspaceId)
        .is("revoked_at", null),
      supabase.from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("status", "open"),
      supabase
        .from("alerts")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("status", "open")
        .in("severity", ["critical", "high"]),
      supabase.from("authority_decisions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      loadLastSeenByAgent(supabase, workspaceId),
      loadUsageEvents(supabase, workspaceId, usageSince),
    ]);

  const decisions = (decisionsRes.data as DecisionRow[] | null) ?? [];
  const events = (eventsRes.data as EventRow[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; display_name: string; status: string }[] | null) ?? [];

  type PolicyRow = {
    agent_id: string;
    expires_at: string;
    max_amount: number | null;
    budget_amount: number | null;
    max_tokens: number | null;
    max_compute_seconds: number | null;
    max_tool_calls: number | null;
  };
  const policies = ((policiesRes.data as PolicyRow[] | null) ?? []).filter((policy) => !isExpired(policy.expires_at));
  const sumLimit = (values: (number | null)[]) => {
    const nums = values.filter((value): value is number => typeof value === "number" && value > 0);
    return nums.length ? nums.reduce((total, value) => total + value, 0) : null;
  };
  const spendLimit = sumLimit(policies.map((policy) => policy.budget_amount ?? policy.max_amount));
  const tokenLimit = sumLimit(policies.map((policy) => policy.max_tokens));
  const computeLimit = sumLimit(policies.map((policy) => policy.max_compute_seconds));
  const toolLimit = sumLimit(policies.map((policy) => policy.max_tool_calls));
  const totals = summarise(resourceRows, new Map()).totals;
  const pctOf = (used: number, limit: number | null) => (limit && limit > 0 ? Math.round((used / limit) * 100) : 0);
  const budgetPressurePct = Math.max(
    pctOf(totals.amount, spendLimit),
    pctOf(totals.tokens, tokenLimit),
    pctOf(totals.computeSeconds, computeLimit),
    pctOf(totals.toolCalls, toolLimit),
  );

  const { signals: monitorSignals, combined: combinedStatus } = workspaceSignals({
    agents,
    activePolicyAgentIds: new Set(policies.map((policy) => policy.agent_id)),
    activePolicyCount: policies.length,
    decisionCount: decisionCountRes.count ?? 0,
    telemetryCount: telemetryCountRes.count ?? 0,
    openAlertCount: openAlertsRes.count ?? 0,
    criticalAlertCount: criticalAlertsRes.count ?? 0,
    budgetPressurePct,
    lastSeen,
  });

  const rows: Row[] = [
    ...decisions.map((decision) => ({
      id: `d-${decision.id}`,
      kind: "decision" as const,
      title: `${decision.allowed ? "Allowed" : "Denied"} ${humanize(decision.action)}`,
      detail: `${humanize(decision.resource)} · ${decision.decision_code}`,
      agentId: decision.agent_id,
      agentName: nameOf(decision.agents),
      createdAt: decision.created_at,
      status: (decision.allowed ? "allowed" : "denied") as Row["status"],
      source: "decision",
    })),
    ...events.map((event) => ({
      id: `e-${event.id}`,
      kind: "event" as const,
      title: humanize(event.event_type),
      detail:
        [
          event.provider,
          event.model,
          event.tool_name ?? event.data_resource,
          event.input_tokens !== null || event.output_tokens !== null
            ? `${formatCompact((event.input_tokens ?? 0) + (event.output_tokens ?? 0))} tokens`
            : null,
          event.compute_seconds !== null ? `${formatCompact(Number(event.compute_seconds))}s` : null,
          event.amount !== null ? formatCurrency(Number(event.amount)) : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Gateway telemetry",
      agentId: event.agent_id,
      agentName: nameOf(event.agents),
      createdAt: event.created_at,
      status: (event.status === "blocked" ? "blocked" : "allowed") as Row["status"],
      source: event.source,
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const allowedCount = rows.filter((r) => r.status === "allowed").length;
  const deniedCount = rows.filter((r) => r.status === "denied" || r.status === "blocked").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent intelligence"
        title="Live monitor"
        description="Continuous view of agent actions, policy/authority verdicts, and resource consumption. Events appear here automatically when your agent is connected through the Remit guard."
        actions={
          <div className="flex flex-wrap gap-2">
            <LiveRefresh />
            <Link href="/integrations" className="btn btn-primary">
              <Activity className="h-3.5 w-3.5" />
              Connect agent
            </Link>
            <Link href="/audit" className="btn btn-secondary">
              Audit centre
            </Link>
          </div>
        }
      />

      <Panel className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Combined monitoring status</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone={combinedStatus.tone}>{combinedStatus.headline}</Badge>
            <span className="text-[11px] text-slate-500">Live feed, authority, policy, budgets and alerts together.</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {monitorSignals.map((signal) => (
            <Badge key={signal.label} tone={signal.tone}>
              {signal.label}
            </Badge>
          ))}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <form method="get" className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="agent" className="label">
              Agent
            </label>
            <select id="agent" name="agent" defaultValue={agentFilter} className="input">
              <option value="all">All agents</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.display_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="type" className="label">
              Event type
            </label>
            <select id="type" name="type" defaultValue={typeFilter} className="input">
              <option value="all">Everything</option>
              <option value="decisions">Authority decisions</option>
              <option value="token_usage">Token usage</option>
              <option value="compute_usage">Compute usage</option>
              <option value="financial">Financial</option>
              <option value="tool_call">Tool calls</option>
              <option value="data_access">Data access</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-secondary w-full">
              Apply
            </button>
          </div>
          {agentFilter !== "all" || typeFilter !== "all" ? (
            <div className="flex items-end">
              <Link href="/activity" className="btn btn-ghost w-full">
                Clear
              </Link>
            </div>
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-3 text-[11px]">
          <span className="text-slate-500">Feed snapshot:</span>
          <Badge tone={deniedCount > 0 ? "warning" : "success"}>{deniedCount} denied/blocked</Badge>
          <Badge tone="neutral">{allowedCount} allowed</Badge>
          <Badge tone="muted">{rows.length} total</Badge>
          <span className="ml-auto flex flex-wrap gap-3">
            <Link href="/authority" className="text-cyan-200 hover:text-cyan-100">Authority</Link>
            <Link href="/policies" className="text-cyan-200 hover:text-cyan-100">Policy/ethics</Link>
            <Link href="/budgets" className="text-cyan-200 hover:text-cyan-100">Budgets</Link>
            <Link href="/alerts" className="text-cyan-200 hover:text-cyan-100">Alerts</Link>
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Bot}
              title="No monitored activity yet"
              description="Connect your agent with the Remit guard SDK so every action is checked and reported automatically. Manual checks also appear here, but automatic monitoring is the primary path."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link href="/integrations" className="btn btn-primary">
                    Connect agent
                  </Link>
                  <Link href="/verify" className="btn btn-secondary">
                    Manual check
                  </Link>
                </div>
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {rows.slice(0, 120).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span
                  className={
                    row.status === "denied" || row.status === "blocked"
                      ? "flex h-7 w-7 items-center justify-center rounded-md border border-rose-400/20 bg-rose-400/[0.06]"
                      : "flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]"
                  }
                >
                  {row.kind === "decision" ? (
                    row.status === "allowed" ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-200" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-200" />
                    )
                  ) : (
                    <Activity className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] text-slate-200">{row.title}</p>
                  <p className="truncate text-[10.5px] text-slate-600">{row.detail}</p>
                </div>

                {row.agentId ? (
                  <Link href={`/agents/${row.agentId}`} className="text-[10.5px] text-slate-500 hover:text-cyan-200">
                    {row.agentName ?? "Unknown agent"}
                  </Link>
                ) : null}

                <Badge
                  tone={
                    row.kind === "decision"
                      ? row.status === "allowed"
                        ? "success"
                        : "danger"
                      : row.source === "observed"
                        ? "success"
                        : row.source === "estimated"
                          ? "info"
                          : row.source === "simulated"
                            ? "warning"
                            : "muted"
                  }
                >
                  {row.kind === "decision" ? (row.status === "allowed" ? "allowed" : "denied") : row.source}
                </Badge>

                <span className="w-16 text-right text-[10px] text-slate-600" title={formatDateTime(row.createdAt)}>
                  {formatRelative(row.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
