import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarClock, Plus, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { emptyUsage, loadUsageByAgent } from "@/lib/app/fleet";
import { formatCompact, formatCurrency, formatDate, formatRelative, humanize, isExpired } from "@/lib/app/format";
import {
  Badge,
  DemoBadge,
  EmptyState,
  PageHeader,
  Panel,
  tdClass,
  thClass,
  type Tone,
} from "@/components/ui";

export const metadata: Metadata = { title: "Policies & boundaries · CREATE" };

type AgentRef = { id: string; display_name: string; external_id: string } | { id: string; display_name: string; external_id: string }[] | null;

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  allowed_actions: string[] | null;
  allowed_resources: string[] | null;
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

function stateOf(policy: PolicyRow): { label: string; tone: Tone } {
  if (policy.revoked_at) return { label: "Revoked", tone: "danger" };
  if (isExpired(policy.expires_at)) return { label: "Expired", tone: "danger" };
  return { label: "Live", tone: "success" };
}

function hasBudget(policy: PolicyRow): boolean {
  return [policy.budget_amount, policy.max_tokens, policy.max_compute_seconds, policy.max_tool_calls].some(
    (value) => value !== null && value !== undefined,
  );
}

export default async function PoliciesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; agent?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const base =
    "id, agent_id, name, allowed_actions, allowed_resources, max_amount, expires_at, revoked_at, current_version, updated_at, agents ( id, display_name, external_id )";
  const withBudgets = `${base.replace("updated_at,", "updated_at, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, is_demo,")}`;

  const [agentsRes, budgetProbe] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    // Body request so a missing table (migration 0002 not applied) surfaces an error.
    supabase.from("usage_events").select("id", { count: "exact" }).eq("workspace_id", workspaceId).limit(1),
  ]);

  const budgetSchema = !budgetProbe.error;

  const policiesWithBudgets = await supabase
    .from("authority_policies")
    .select(withBudgets)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);

  let policyData: unknown = policiesWithBudgets.data;
  if (policiesWithBudgets.error) {
    const fallback = await supabase
      .from("authority_policies")
      .select(base)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    policyData = fallback.data;
  }

  const agents = (agentsRes.data as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? [];
  const allPolicies = (policyData as PolicyRow[] | null) ?? [];

  const state = params.state ?? "live";
  const agentFilter = params.agent ?? "all";

  const filtered = allPolicies.filter((policy) => {
    if (agentFilter !== "all" && policy.agent_id !== agentFilter) return false;
    if (state === "live") return !policy.revoked_at && !isExpired(policy.expires_at);
    if (state === "revoked") return Boolean(policy.revoked_at);
    if (state === "expired") return !policy.revoked_at && isExpired(policy.expires_at);
    return true;
  });

  const usage = budgetSchema
    ? await loadUsageByAgent(supabase, workspaceId, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
    : new Map();

  const live = allPolicies.filter((policy) => !policy.revoked_at && !isExpired(policy.expires_at));
  const withCeiling = live.filter((policy) => policy.max_amount !== null).length;
  const withCumulative = live.filter(hasBudget).length;
  const uncovered = agents.filter(
    (agent) => agent.status === "active" && !live.some((policy) => policy.agent_id === agent.id),
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human authority"
        title="Policies & boundaries"
        description="Every action ceiling and cumulative resource boundary that a human has granted, in one view. Per-action limits cap a single request; cumulative budgets cap the lifetime of the authority."
        actions={
          <>
            <Link href="/budgets" className="btn btn-secondary">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Budgets & limits
            </Link>
            <Link href="/authority/new" className="btn btn-primary">
              <Plus className="h-3.5 w-3.5" />
              Grant authority
            </Link>
          </>
        }
      />

      {!budgetSchema ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-4 py-3 text-[11.5px] leading-5 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Cumulative budget columns are not available yet. Apply migration 0002 to store and enforce resource
            boundaries. Existing action and resource scopes are still shown below.
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Live policies" value={live.length} />
        <Metric label="With an action ceiling" value={withCeiling} />
        <Metric label="With cumulative budgets" value={withCumulative} tone={withCumulative > 0 ? "success" : "warning"} />
        <Metric label="Active agents uncovered" value={uncovered} tone={uncovered > 0 ? "warning" : "success"} />
      </div>

      <Panel className="overflow-hidden">
        <form method="get" className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-end">
          <div className="sm:w-44">
            <label htmlFor="state" className="label">
              Lifecycle state
            </label>
            <select id="state" name="state" defaultValue={state} className="input">
              <option value="live">Live</option>
              <option value="expired">Expired</option>
              <option value="revoked">Revoked</option>
              <option value="all">All</option>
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
              icon={ShieldCheck}
              title={allPolicies.length === 0 ? "No boundaries defined yet" : "No policies match these filters"}
              description={
                agents.length === 0
                  ? "Register an agent first, then grant authority with an action scope and resource boundaries."
                  : allPolicies.length === 0
                    ? "A policy is the only place authority and budgets are created. Nothing is inferred from an agent's name."
                    : "Adjust the lifecycle state or agent filter."
              }
              action={
                agents.length === 0 ? (
                  <Link href="/agents/new" className="btn btn-primary">
                    Register an agent
                  </Link>
                ) : (
                  <Link href="/authority/new" className="btn btn-primary">
                    Grant authority
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className={thClass}>Policy / agent</th>
                  <th className={thClass}>Scope</th>
                  <th className={thClass}>Per-action ceiling</th>
                  <th className={thClass}>Cumulative boundaries</th>
                  <th className={thClass}>30d used</th>
                  <th className={thClass}>State</th>
                  <th className={thClass}>Expiry</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((policy) => {
                  const agent = agentOf(policy);
                  const used = usage.get(policy.agent_id) ?? emptyUsage();
                  const policyState = stateOf(policy);
                  return (
                    <tr key={policy.id} className="group">
                      <td className={tdClass}>
                        <Link href={`/authority/${policy.id}`} className="block">
                          <span className="flex items-center gap-2">
                            <span className="font-medium text-slate-100 group-hover:text-white">{policy.name}</span>
                            {policy.is_demo ? <DemoBadge /> : null}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2 text-[10.5px] text-slate-600">
                            <Badge tone="accent">v{policy.current_version}</Badge>
                            {agent ? (
                              <span className="truncate">{agent.display_name}</span>
                            ) : (
                              <span>Unknown agent</span>
                            )}
                          </span>
                        </Link>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[11px] text-slate-400">
                          {(policy.allowed_actions ?? []).length} actions · {(policy.allowed_resources ?? []).length}{" "}
                          resources
                        </p>
                        <p className="mt-1 line-clamp-1 max-w-[210px] text-[10px] text-slate-600">
                          {(policy.allowed_actions ?? []).map(humanize).join(", ") || "No actions"}
                        </p>
                      </td>
                      <td className={tdClass}>
                        <span className="text-[11.5px] text-slate-300">
                          {policy.max_amount === null ? "No ceiling" : formatCurrency(Number(policy.max_amount))}
                        </span>
                        <p className="mt-0.5 text-[10px] text-slate-600">single request</p>
                      </td>
                      <td className={tdClass}>
                        {budgetSchema ? (
                          <dl className="space-y-0.5 text-[10.5px]">
                            <BoundaryLine label="Spend" value={policy.budget_amount} format={(v) => formatCurrency(v)} />
                            <BoundaryLine label="Tokens" value={policy.max_tokens} format={(v) => formatCompact(v)} />
                            <BoundaryLine
                              label="Compute"
                              value={policy.max_compute_seconds}
                              format={(v) => `${formatCompact(v)}s`}
                            />
                            <BoundaryLine label="Tools" value={policy.max_tool_calls} format={(v) => formatCompact(v)} />
                          </dl>
                        ) : (
                          <span className="text-[10.5px] text-slate-600">Migration 0002 required</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        {budgetSchema ? (
                          <dl className="space-y-0.5 text-[10.5px] text-slate-400">
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Spend</dt>
                              <dd>{formatCurrency(used.amount ?? 0)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Tokens</dt>
                              <dd>{formatCompact(used.tokens ?? 0)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Compute</dt>
                              <dd>{formatCompact(used.computeSeconds ?? 0)}s</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Tools</dt>
                              <dd>{formatCompact(used.toolCalls ?? 0)}</dd>
                            </div>
                          </dl>
                        ) : (
                          <span className="text-[10.5px] text-slate-600">—</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        <Badge tone={policyState.tone}>{policyState.label}</Badge>
                      </td>
                      <td className={tdClass}>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <CalendarClock className="h-3 w-3 text-slate-600" />
                          {formatDate(policy.expires_at)}
                        </span>
                        <p className="mt-0.5 text-[10px] text-slate-600">Updated {formatRelative(policy.updated_at)}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2">
        <Panel className="p-4">
          <p className="text-[11px] font-medium text-slate-300">Per-action ceiling</p>
          <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">
            Applies to one money-moving request. An action that requires an amount but does not carry one is denied.
          </p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] font-medium text-slate-300">Cumulative budget</p>
          <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">
            Applies across the life of the authority and every delegated child. Usage that cannot be read fails closed.
          </p>
        </Panel>
      </div>
    </div>
  );
}

function Metric({ label, value, tone = "neutral" }: { label: string; value: number; tone?: Tone }) {
  const color =
    tone === "success" ? "text-emerald-200" : tone === "warning" ? "text-amber-200" : "text-slate-100";
  return (
    <Panel className="p-4">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Panel>
  );
}

function BoundaryLine({
  label,
  value,
  format,
}: {
  label: string;
  value: number | null | undefined;
  format: (value: number) => string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className={value === null || value === undefined ? "text-slate-700" : "text-slate-400"}>
        {value === null || value === undefined ? "No limit" : format(Number(value))}
      </dd>
    </div>
  );
}
