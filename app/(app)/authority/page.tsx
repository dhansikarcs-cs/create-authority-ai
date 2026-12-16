import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Plus, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { loadUsageByAgent, emptyUsage } from "@/lib/app/fleet";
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

export const metadata: Metadata = { title: "Authority management · CREATE" };

type PolicyRow = {
  id: string;
  agent_id: string;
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
  created_at: string;
  updated_at: string;
  agents: { id: string; display_name: string; external_id: string } | { id: string; display_name: string; external_id: string }[] | null;
};

function agentOf(row: PolicyRow): { id: string; display_name: string; external_id: string } | null {
  if (!row.agents) return null;
  return Array.isArray(row.agents) ? (row.agents[0] ?? null) : row.agents;
}

function statusTone(policy: PolicyRow): { label: string; tone: Tone } {
  if (policy.revoked_at) return { label: "Revoked", tone: "danger" };
  if (isExpired(policy.expires_at)) return { label: "Expired", tone: "danger" };
  return { label: "Live", tone: "success" };
}

export default async function AuthorityPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; agent?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [policiesRes, agentsRes] = await Promise.all([
    supabase
      .from("authority_policies")
      .select(
        "id, agent_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, is_demo, created_at, updated_at, agents ( id, display_name, external_id )",
      )
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
  ]);

  const allPolicies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? [];

  const state = params.state ?? "live";
  const agentFilter = params.agent ?? "all";

  const filtered = allPolicies.filter((policy) => {
    if (agentFilter !== "all" && policy.agent_id !== agentFilter) return false;
    if (state === "live") return !policy.revoked_at && !isExpired(policy.expires_at);
    if (state === "revoked") return Boolean(policy.revoked_at);
    if (state === "expired") return !policy.revoked_at && isExpired(policy.expires_at);
    return true;
  });

  const usage = await loadUsageByAgent(supabase, workspaceId, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

  const livePolicies = allPolicies.filter((policy) => !policy.revoked_at && !isExpired(policy.expires_at));
  const coveredAgents = new Set(livePolicies.map((policy) => policy.agent_id));
  const uncoveredAgents = agents.filter((agent) => !coveredAgents.has(agent.id) && agent.status === "active");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human authority"
        title="Authority management"
        description="Define what each agent may do, which resources it may touch, and the cumulative budgets a human has granted."
        actions={
          <Link href="/authority/new" className="btn btn-primary">
            <Plus className="h-3.5 w-3.5" />
            Grant authority
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Live policies" value={livePolicies.length} />
        <Metric label="Expired" value={allPolicies.filter((p) => !p.revoked_at && isExpired(p.expires_at)).length} />
        <Metric label="Revoked" value={allPolicies.filter((p) => p.revoked_at).length} />
        <Metric label="Active agents uncovered" value={uncoveredAgents.length} tone={uncoveredAgents.length > 0 ? "warning" : "success"} />
      </div>

      {uncoveredAgents.length > 0 ? (
        <Panel className="flex flex-col gap-3 border-amber-400/20 bg-amber-400/[0.04] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[12.5px] font-medium text-amber-100">
              {uncoveredAgents.length} active agent{uncoveredAgents.length === 1 ? "" : "s"} have no live human-granted authority
            </p>
            <p className="mt-0.5 text-[11px] text-amber-200/70">
              Without a policy their actions cannot pass deterministic verification.
            </p>
          </div>
          <Link href="/authority/new" className="btn btn-secondary shrink-0">
            Grant authority
          </Link>
        </Panel>
      ) : null}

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
              title={allPolicies.length === 0 ? "No authority granted yet" : "No policies match these filters"}
              description={
                agents.length === 0
                  ? "Register an agent first, then grant it scoped authority and budgets."
                  : allPolicies.length === 0
                    ? "A live policy is required before an agent can pass verification or consume resources through the gateway."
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
                  <th className={thClass}>Authority</th>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>State</th>
                  <th className={thClass}>Scope</th>
                  <th className={thClass}>Budgets (30d used)</th>
                  <th className={thClass}>Expiry</th>
                  <th className={thClass}>Updated</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((policy) => {
                  const agent = agentOf(policy);
                  const agentUsage = usage.get(policy.agent_id) ?? emptyUsage();
                  const state = statusTone(policy);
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
                            <span className="font-mono">{policy.id.slice(0, 8)}</span>
                          </span>
                        </Link>
                      </td>
                      <td className={tdClass}>
                        {agent ? (
                          <Link href={`/agents/${agent.id}`} className="text-[12px] text-slate-300 hover:text-cyan-200">
                            {agent.display_name}
                            <span className="mt-0.5 block font-mono text-[10px] text-slate-600">{agent.external_id}</span>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-600">Unknown agent</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        <Badge tone={state.tone}>{state.label}</Badge>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[11px] text-slate-400">
                          {(policy.allowed_actions ?? []).length} actions · {(policy.allowed_resources ?? []).length} resources
                        </p>
                        <p className="mt-1 line-clamp-1 max-w-[220px] text-[10px] text-slate-600">
                          {(policy.allowed_actions ?? []).map(humanize).join(", ") || "No actions"}
                        </p>
                      </td>
                      <td className={tdClass}>
                        <dl className="space-y-0.5 text-[10.5px]">
                          <BudgetLine
                            label="Spend"
                            used={formatCurrency(agentUsage.amount ?? 0)}
                            limit={policy.budget_amount === null ? null : formatCurrency(Number(policy.budget_amount))}
                          />
                          <BudgetLine
                            label="Tokens"
                            used={formatCompact(agentUsage.tokens ?? 0)}
                            limit={policy.max_tokens === null ? null : formatCompact(Number(policy.max_tokens))}
                          />
                          <BudgetLine
                            label="Compute"
                            used={`${formatCompact(agentUsage.computeSeconds ?? 0)}s`}
                            limit={policy.max_compute_seconds === null ? null : `${formatCompact(Number(policy.max_compute_seconds))}s`}
                          />
                        </dl>
                      </td>
                      <td className={tdClass}>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                          <CalendarClock className="h-3 w-3 text-slate-600" />
                          {formatDate(policy.expires_at)}
                        </span>
                        <p className="mt-0.5 text-[10px] text-slate-600">
                          {policy.revoked_at ? `Revoked ${formatRelative(policy.revoked_at)}` : isExpired(policy.expires_at) ? "Past expiry" : "Active"}
                        </p>
                      </td>
                      <td className={tdClass}>
                        <span className="text-[11px] text-slate-600">{formatRelative(policy.updated_at)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="text-[11px] leading-5 text-slate-600">
        Per-action amount ceilings and cumulative budgets are both enforced deterministically. A child delegation may never
        exceed the budget of the authority it inherits.{" "}
        <Link href="/delegation" className="text-cyan-200 hover:text-cyan-100">
          Review delegation
        </Link>
        .
      </p>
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

function BudgetLine({ label, used, limit }: { label: string; used: string; limit: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className={limit ? "text-slate-400" : "text-slate-600"}>
        {used}
        {limit ? <span className="text-slate-600"> / {limit}</span> : <span className="text-slate-700"> · none</span>}
      </dd>
    </div>
  );
}
