import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  BrainCircuit,
  CalendarClock,
  CircleDollarSign,
  Cpu,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { emptyUsage, loadUsageByAgent } from "@/lib/app/fleet";
import { formatCompact, formatCurrency, formatDate, formatRelative, isExpired } from "@/lib/app/format";
import {
  Badge,
  DemoBadge,
  EmptyState,
  Meter,
  PageHeader,
  Panel,
  tdClass,
  thClass,
  type Tone,
} from "@/components/ui";
import type { AuthorityUsage } from "@/lib/authority/types";

export const metadata: Metadata = { title: "Budgets & limits · CREATE" };

const WINDOW_DAYS = 30;

type AgentRef =
  | { id: string; display_name: string; external_id: string }
  | { id: string; display_name: string; external_id: string }[]
  | null;

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  max_amount: number | null;
  budget_amount?: number | null;
  max_tokens?: number | null;
  max_compute_seconds?: number | null;
  max_tool_calls?: number | null;
  expires_at: string;
  revoked_at: string | null;
  current_version: number;
  is_demo?: boolean;
  updated_at: string;
  agents: AgentRef;
};

function agentOf(row: PolicyRow): { id: string; display_name: string; external_id: string } | null {
  if (!row.agents) return null;
  return Array.isArray(row.agents) ? (row.agents[0] ?? null) : row.agents;
}

interface BufferMeter {
  key: string;
  label: string;
  used: number;
  limit: number | null;
  format: (value: number) => string;
}

/**
 * The four cumulative boundaries a policy can set. A null limit means the
 * boundary was not granted; it is not treated as unlimited enforcement.
 */
function bufferMeters(policy: PolicyRow, usage: AuthorityUsage): BufferMeter[] {
  const limit = (value: number | null | undefined): number | null =>
    value === null || value === undefined ? null : Number(value);
  return [
    {
      key: "spend",
      label: "Spend",
      used: usage.amount ?? 0,
      limit: limit(policy.budget_amount),
      format: (value) => formatCurrency(value),
    },
    {
      key: "tokens",
      label: "Tokens",
      used: usage.tokens ?? 0,
      limit: limit(policy.max_tokens),
      format: (value) => formatCompact(value),
    },
    {
      key: "compute",
      label: "Compute",
      used: usage.computeSeconds ?? 0,
      limit: limit(policy.max_compute_seconds),
      format: (value) => `${formatCompact(value)}s`,
    },
    {
      key: "tools",
      label: "Tool calls",
      used: usage.toolCalls ?? 0,
      limit: limit(policy.max_tool_calls),
      format: (value) => formatCompact(value),
    },
  ];
}

function budgeted(meters: BufferMeter[]): BufferMeter[] {
  return meters.filter((meter) => meter.limit !== null);
}

function worstRatio(meters: BufferMeter[]): number | null {
  const set = budgeted(meters);
  if (set.length === 0) return null;
  let worst = 0;
  for (const meter of set) {
    const limit = meter.limit ?? 0;
    const ratio = limit > 0 ? meter.used / limit : meter.used > 0 ? 1 : 0;
    if (ratio > worst) worst = ratio;
  }
  return worst;
}

/** Derived purely from recorded usage and the granted limit. */
function utilisation(ratio: number | null): { label: string; tone: Tone } {
  if (ratio === null) return { label: "No budget", tone: "muted" };
  if (ratio >= 1) return { label: "Over budget", tone: "danger" };
  if (ratio >= 0.85) return { label: "Near limit", tone: "warning" };
  return { label: "Within budget", tone: "success" };
}

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; agent?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const base =
    "id, agent_id, name, max_amount, expires_at, revoked_at, current_version, updated_at, agents ( id, display_name, external_id )";
  const withBudgets = `${base.replace("updated_at,", "updated_at, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, is_demo,")}`;

  const [agentsRes, telemetryProbe, policiesWithBudgets] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    // A body request (not `head`) so a missing table surfaces an error instead of a misleading 204.
    supabase.from("usage_events").select("id", { count: "exact" }).eq("workspace_id", workspaceId).limit(1),
    supabase
      .from("authority_policies")
      .select(withBudgets)
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const schemaReady = !telemetryProbe.error;

  let policyData: unknown = policiesWithBudgets.data;
  if (policiesWithBudgets.error) {
    const fallback = await supabase
      .from("authority_policies")
      .select(base)
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    policyData = fallback.data;
  }

  const agents =
    (agentsRes.data as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? [];
  const policies = (policyData as PolicyRow[] | null) ?? [];
  const livePolicies = policies.filter((policy) => !isExpired(policy.expires_at));

  const usageByAgent = schemaReady ? await loadUsageByAgent(supabase, workspaceId, since) : new Map<string, AuthorityUsage>();

  const rows = livePolicies.map((policy) => {
    const usage = usageByAgent.get(policy.agent_id) ?? emptyUsage();
    const meters = bufferMeters(policy, usage);
    return { policy, meters, ratio: worstRatio(meters) };
  });

  const budgetedRows = rows.filter((row) => budgeted(row.meters).length > 0);
  const overBudget = budgetedRows.filter((row) => (row.ratio ?? 0) >= 1).length;
  const nearLimit = budgetedRows.filter((row) => {
    const ratio = row.ratio ?? 0;
    return ratio >= 0.85 && ratio < 1;
  }).length;

  const coveredAgentIds = new Set(budgetedRows.map((row) => row.policy.agent_id));
  const uncoveredAgents = agents.filter((agent) => agent.status === "active" && !coveredAgentIds.has(agent.id));

  const state = params.state ?? "all";
  const agentFilter = params.agent ?? "all";

  const filtered = budgetedRows.filter((row) => {
    if (agentFilter !== "all" && row.policy.agent_id !== agentFilter) return false;
    const ratio = row.ratio;
    if (state === "over") return ratio !== null && ratio >= 1;
    if (state === "warning") return ratio !== null && ratio >= 0.85 && ratio < 1;
    if (state === "within") return ratio !== null && ratio < 0.85;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resource intelligence"
        title="Budgets & limits"
        description="Cumulative spend, token, compute and tool-call boundaries granted to each live authority. Usage is recorded telemetry, never estimated from agent names."
        actions={
          <>
            <Link href="/policies" className="btn btn-secondary">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Policies & boundaries
            </Link>
            <Link href="/authority/new" className="btn btn-primary">
              <Plus className="h-3.5 w-3.5" />
              Grant authority
            </Link>
          </>
        }
      />

      {!schemaReady ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-4 py-3 text-[11.5px] leading-5 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Cumulative budgets and telemetry need migration 0002 applied to this database. Per-action ceilings and
            authority scope continue to work. Nothing on this page is inferred while the columns are missing.
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.015] px-4 py-3 text-[11px] leading-5 text-slate-500">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-200" />
          <span>
            Figures show recorded usage over the trailing {WINDOW_DAYS} days against the granted cumulative limit. The
            gateway enforces using trusted lifetime usage at decision time, so this operator view can understate
            consumption — it never overstates it.
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Budgeted authorities" value={budgetedRows.length} />
        <Metric label="Over budget" value={overBudget} tone={overBudget > 0 ? "danger" : "success"} />
        <Metric label="Near limit" value={nearLimit} tone={nearLimit > 0 ? "warning" : "success"} />
        <Metric
          label="Active agents without a budget"
          value={uncoveredAgents.length}
          tone={uncoveredAgents.length > 0 ? "warning" : "success"}
        />
      </div>

      {!schemaReady ? (
        <Panel className="p-6">
          <EmptyState
            icon={SlidersHorizontal}
            title="Cumulative budgets are not available yet"
            description="Once migration 0002 is applied, this page will show spend, token, compute and tool-call utilisation for every live authority. Per-action ceilings you already granted remain visible on the policy itself."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link href="/policies" className="btn btn-secondary">
                  View policies
                </Link>
                <Link href="/authority/new" className="btn btn-primary">
                  Grant authority
                </Link>
              </div>
            }
          />
          {livePolicies.length > 0 ? (
            <div className="mt-6 overflow-x-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th className={thClass}>Policy / agent</th>
                    <th className={thClass}>Per-action ceiling</th>
                    <th className={thClass}>Cumulative budget</th>
                    <th className={thClass}>Expiry</th>
                  </tr>
                </thead>
                <tbody>
                  {livePolicies.map((policy) => {
                    const agent = agentOf(policy);
                    return (
                      <tr key={policy.id}>
                        <td className={tdClass}>
                          <Link href={`/authority/${policy.id}`} className="font-medium text-slate-200 hover:text-cyan-200">
                            {policy.name}
                          </Link>
                          <p className="mt-0.5 text-[10.5px] text-slate-600">{agent?.display_name ?? "Unknown agent"}</p>
                        </td>
                        <td className={tdClass}>
                          {policy.max_amount === null ? "No ceiling" : formatCurrency(Number(policy.max_amount))}
                        </td>
                        <td className={tdClass}>
                          <span className="text-[10.5px] text-slate-600">Migration 0002 required</span>
                        </td>
                        <td className={tdClass}>
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                            <CalendarClock className="h-3 w-3 text-slate-600" />
                            {formatDate(policy.expires_at)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </Panel>
      ) : budgetedRows.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={SlidersHorizontal}
            title={livePolicies.length === 0 ? "No live authority to budget" : "No cumulative budgets set"}
            description={
              livePolicies.length === 0
                ? "Register an agent and grant authority with a spend, token, compute or tool-call limit. Budgets live on the grant itself."
                : "Your live policies define action scope but no cumulative limit. Edit a policy to add spend, token, compute or tool-call budgets."
            }
            action={
              livePolicies.length === 0 ? (
                <Link href={agents.length === 0 ? "/agents/new" : "/authority/new"} className="btn btn-primary">
                  {agents.length === 0 ? "Register an agent" : "Grant authority"}
                </Link>
              ) : (
                <Link href={`/authority/${livePolicies[0].id}/edit`} className="btn btn-primary">
                  Edit a policy
                </Link>
              )
            }
          />
        </Panel>
      ) : (
        <Panel className="overflow-hidden">
          <form method="get" className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-end">
            <div className="sm:w-52">
              <label htmlFor="state" className="label">
                Utilisation
              </label>
              <select id="state" name="state" defaultValue={state} className="input">
                <option value="all">All budgeted</option>
                <option value="over">Over budget</option>
                <option value="warning">Near limit</option>
                <option value="within">Within budget</option>
              </select>
            </div>
            <div className="sm:w-64">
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
            <button type="submit" className="btn btn-secondary">
              Filter
            </button>
          </form>

          {filtered.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={SlidersHorizontal}
                title="No budgets match these filters"
                description="Adjust the utilisation state or agent filter to see other budgeted authorities."
                action={
                  <Link href="/budgets" className="btn btn-secondary">
                    Reset filters
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th className={thClass}>Policy / agent</th>
                    <th className={thClass}>Recorded usage vs. cumulative limit</th>
                    <th className={thClass}>State</th>
                    <th className={thClass}>Expiry</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const agent = agentOf(row.policy);
                    const stateBadge = utilisation(row.ratio);
                    const set = budgeted(row.meters);
                    return (
                      <tr key={row.policy.id} className="align-top">
                        <td className={tdClass}>
                          <Link
                            href={`/authority/${row.policy.id}`}
                            className="flex items-center gap-2 font-medium text-slate-100 hover:text-cyan-200"
                          >
                            <span>{row.policy.name}</span>
                            {row.policy.is_demo ? <DemoBadge /> : null}
                          </Link>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-600">
                            <Bot className="h-3 w-3" />
                            {agent?.display_name ?? "Unknown agent"}
                            <Badge tone="accent" className="ml-1">
                              v{row.policy.current_version}
                            </Badge>
                          </p>
                          <p className="mt-1 text-[10px] text-slate-700">
                            Per-action ceiling{" "}
                            <span className="text-slate-500">
                              {row.policy.max_amount === null
                                ? "not set"
                                : formatCurrency(Number(row.policy.max_amount))}
                            </span>
                          </p>
                        </td>
                        <td className={tdClass}>
                          <div className="grid min-w-[320px] gap-x-5 gap-y-3 sm:grid-cols-2">
                            {set.map((meter) => (
                              <Meter
                                key={meter.key}
                                label={meter.label}
                                used={meter.used}
                                limit={meter.limit}
                                format={meter.format}
                              />
                            ))}
                          </div>
                          <p className="mt-2 text-[10px] text-slate-700">
                            Last {WINDOW_DAYS} days · {set.length} limit{set.length === 1 ? "" : "s"} granted
                          </p>
                        </td>
                        <td className={tdClass}>
                          <Badge tone={stateBadge.tone}>{stateBadge.label}</Badge>
                        </td>
                        <td className={tdClass}>
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                            <CalendarClock className="h-3 w-3 text-slate-600" />
                            {formatDate(row.policy.expires_at)}
                          </span>
                          <p className="mt-0.5 text-[10px] text-slate-600">
                            Updated {formatRelative(row.policy.updated_at)}
                          </p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <BoundaryNote
          icon={CircleDollarSign}
          title="Spend budget"
          text="Cumulative amount across the authority's lifetime. A single request is also checked against the per-action ceiling."
        />
        <BoundaryNote
          icon={BrainCircuit}
          title="Token budget"
          text="Input and output tokens attributed to the agent. Only accepted telemetry is counted."
        />
        <BoundaryNote
          icon={Cpu}
          title="Compute & tool budgets"
          text="Compute seconds and tool invocations are separated so one noisy workload cannot silently consume another allowance."
        />
      </div>

      {uncoveredAgents.length > 0 ? (
        <Panel className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
            <div>
              <p className="text-[12px] font-medium text-amber-100">
                {uncoveredAgents.length} active agent{uncoveredAgents.length === 1 ? "" : "s"} without a cumulative budget
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {uncoveredAgents
                  .slice(0, 4)
                  .map((agent) => agent.display_name)
                  .join(", ")}
                {uncoveredAgents.length > 4 ? ` and ${uncoveredAgents.length - 4} more` : ""}
              </p>
            </div>
          </div>
          <Link href="/authority/new" className="btn btn-secondary shrink-0">
            Add a budget
            <ArrowRight className="h-3 w-3" />
          </Link>
        </Panel>
      ) : null}
    </div>
  );
}

function Metric({ label, value, tone = "neutral" }: { label: string; value: number; tone?: Tone }) {
  const color = tone === "danger" ? "text-rose-200" : tone === "warning" ? "text-amber-200" : tone === "success" ? "text-emerald-200" : "text-slate-100";
  return (
    <Panel className="p-4">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Panel>
  );
}

function BoundaryNote({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Wrench;
  title: string;
  text: string;
}) {
  return (
    <Panel className="p-4">
      <p className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
        <Icon className="h-3.5 w-3.5 text-cyan-200" />
        {title}
      </p>
      <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">{text}</p>
    </Panel>
  );
}
