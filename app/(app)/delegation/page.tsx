import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, Bot, CalendarClock, GitBranch, Plus, UserRound } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatCompact, formatCurrency, formatDate, humanize, isExpired } from "@/lib/app/format";
import { Badge, EmptyState, PageHeader, Panel, SectionHeader, StatusBadge, tdClass, thClass } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { revokeDelegation } from "./actions";

export const metadata: Metadata = { title: "Delegation graph · CREATE" };

type AgentRow = {
  id: string;
  display_name: string;
  external_id: string;
  status: "active" | "paused" | "revoked";
};

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  allowed_actions: string[] | null;
  allowed_resources: string[] | null;
  max_amount: number | null;
  budget_amount: number | null;
  max_tokens: number | null;
  expires_at: string;
  current_version: number;
};

type DelegationRow = {
  id: string;
  parent_agent_id: string;
  child_agent_id: string;
  parent_policy_id: string | null;
  delegated_actions: string[] | null;
  allowed_resources: string[] | null;
  max_amount: number | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

function TreeBranch({
  agentId,
  agents,
  policies,
  childrenByParent,
  depth,
  visited,
}: {
  agentId: string;
  agents: Map<string, AgentRow>;
  policies: Map<string, PolicyRow>;
  childrenByParent: Map<string, DelegationRow[]>;
  depth: number;
  visited: Set<string>;
}) {
  const agent = agents.get(agentId);
  if (!agent) return null;
  const policy = policies.get(agentId) ?? null;
  const children = childrenByParent.get(agentId) ?? [];
  const cycle = visited.has(agentId);
  const nextVisited = new Set(visited);
  nextVisited.add(agentId);

  return (
    <li>
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={`/agents/${agent.id}`} className="flex items-center gap-2 text-[12.5px] font-medium text-slate-200 hover:text-cyan-200">
            <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]">
              <Bot className="h-3 w-3 text-slate-400" />
            </span>
            {agent.display_name}
          </Link>
          <div className="flex items-center gap-1.5">
            <StatusBadge status={agent.status} />
            {policy ? (
              <Badge tone={isExpired(policy.expires_at) ? "danger" : "success"}>
                {isExpired(policy.expires_at) ? "Expired" : `v${policy.current_version}`}
              </Badge>
            ) : (
              <Badge tone="info">Inherited</Badge>
            )}
          </div>
        </div>
        <p className="mt-1 font-mono text-[10px] text-slate-600">{agent.external_id}</p>

        {policy ? (
          <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">
            {policy.name} · {formatCurrency(policy.budget_amount === null ? null : Number(policy.budget_amount))} budget ·{" "}
            {policy.max_tokens === null ? "no token cap" : `${formatCompact(Number(policy.max_tokens))} tokens`}
          </p>
        ) : (
          <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">
            No direct policy. Scope comes only from the delegated edge.
          </p>
        )}
      </div>

      {cycle ? (
        <p className="mt-2 pl-4 text-[10.5px] text-rose-200">Cycle detected — this branch is not expanded.</p>
      ) : null}

      {children.length > 0 && !cycle && depth < 6 ? (
        <ul className="ml-4 mt-2 space-y-2 border-l border-white/[0.08] pl-4">
          {children.map((edge) => (
            <div key={edge.id}>
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                <ArrowDown className="h-3 w-3" />
                delegates{" "}
                {(edge.delegated_actions ?? []).slice(0, 4).map((action) => (
                  <span key={action} className="rounded border border-white/[0.07] px-1 py-0.5 font-mono text-[9.5px] text-slate-500">
                    {action}
                  </span>
                ))}
                {(edge.delegated_actions ?? []).length > 4 ? `+${(edge.delegated_actions ?? []).length - 4}` : null}
                {edge.expires_at ? <span>· until {formatDate(edge.expires_at)}</span> : null}
              </div>
              <TreeBranch
                agentId={edge.child_agent_id}
                agents={agents}
                policies={policies}
                childrenByParent={childrenByParent}
                depth={depth + 1}
                visited={nextVisited}
              />
            </div>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default async function DelegationPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [agentsRes, policiesRes, delegationsRes] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase
      .from("authority_policies")
      .select("id, agent_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, expires_at, current_version")
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null),
    supabase
      .from("agent_delegations")
      .select(
        "id, parent_agent_id, child_agent_id, parent_policy_id, delegated_actions, allowed_resources, max_amount, expires_at, revoked_at, created_at",
      )
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const agentRows = (agentsRes.data as AgentRow[] | null) ?? [];
  const policyRows = (policiesRes.data as PolicyRow[] | null) ?? [];
  const liveDelegations = (delegationsRes.data as DelegationRow[] | null) ?? [];

  const agents = new Map(agentRows.map((agent) => [agent.id, agent]));
  const policies = new Map(policyRows.map((policy) => [policy.agent_id, policy]));
  const childrenByParent = new Map<string, DelegationRow[]>();
  for (const edge of liveDelegations) {
    const list = childrenByParent.get(edge.parent_agent_id) ?? [];
    list.push(edge);
    childrenByParent.set(edge.parent_agent_id, list);
  }

  const delegatedChildIds = new Set(liveDelegations.map((edge) => edge.child_agent_id));
  const roots = agentRows.filter((agent) => !delegatedChildIds.has(agent.id));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent intelligence"
        title="Delegation graph"
        description="How human-granted authority propagates from parent agents to children, and where a child's scope has been narrowed."
        actions={
          <Link href="/delegation/new" className="btn btn-primary">
            <Plus className="h-3.5 w-3.5" />
            Delegate authority
          </Link>
        }
      />

      {agentRows.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={GitBranch}
            title="No agents to map"
            description="Register agents and grant authority; delegations only exist between real, stored agents."
            action={
              <Link href="/agents/new" className="btn btn-primary">
                Register an agent
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
          <Panel className="p-5">
            <SectionHeader
              title="Authority lineage"
              description="Each root is an independent authority grant. Children inherit a narrowed scope from their parent."
            />
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.04] p-3">
              <UserRound className="h-3.5 w-3.5 text-cyan-200" />
              <p className="text-[11px] text-cyan-100">
                Human principal · workspace owner grantees define the root policies below.
              </p>
            </div>
            <ul className="mt-3 space-y-3">
              {roots.map((root) => (
                <TreeBranch
                  key={root.id}
                  agentId={root.id}
                  agents={agents}
                  policies={policies}
                  childrenByParent={childrenByParent}
                  depth={0}
                  visited={new Set()}
                />
              ))}
            </ul>
            {roots.length === 0 ? (
              <p className="mt-4 text-[11px] text-slate-600">No root agents resolved from live delegations.</p>
            ) : null}
          </Panel>

          <div className="space-y-5">
            <Panel className="overflow-hidden">
              <div className="p-5">
                <SectionHeader title="Live delegations" description="Narrowed grants; revoking one denies future child actions." />
              </div>
              {liveDelegations.length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState
                    icon={GitBranch}
                    title="No delegations yet"
                    description="Every agent currently holds its own authority. Create a delegation to let a parent agent extend a narrowed scope to a child."
                    action={
                      <Link href="/delegation/new" className="btn btn-secondary">
                        Create delegation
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
                        <th className={thClass}>Parent</th>
                        <th className={thClass}>Child</th>
                        <th className={thClass}>Scope</th>
                        <th className={thClass}>Expiry</th>
                        <th className={thClass} />
                      </tr>
                    </thead>
                    <tbody>
                      {liveDelegations.map((edge) => (
                        <tr key={edge.id}>
                          <td className={tdClass}>
                            <Link href={`/agents/${edge.parent_agent_id}`} className="text-[12px] text-slate-300 hover:text-cyan-200">
                              {agents.get(edge.parent_agent_id)?.display_name ?? "Unknown"}
                            </Link>
                          </td>
                          <td className={tdClass}>
                            <Link href={`/agents/${edge.child_agent_id}`} className="text-[12px] text-slate-300 hover:text-cyan-200">
                              {agents.get(edge.child_agent_id)?.display_name ?? "Unknown"}
                            </Link>
                          </td>
                          <td className={tdClass}>
                            <p className="text-[10.5px] text-slate-500">
                              {(edge.delegated_actions ?? []).length} actions · {(edge.allowed_resources ?? []).length} resources
                            </p>
                            <p className="mt-0.5 line-clamp-1 max-w-[200px] text-[10px] text-slate-600">
                              {(edge.delegated_actions ?? []).map(humanize).join(", ")}
                            </p>
                          </td>
                          <td className={tdClass}>
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500">
                              <CalendarClock className="h-3 w-3 text-slate-600" />
                              {edge.expires_at ? formatDate(edge.expires_at) : "Inherits parent"}
                            </span>
                          </td>
                          <td className={tdClass}>
                            {context.isAdmin ? (
                              <form action={revokeDelegation}>
                                <input type="hidden" name="delegationId" value={edge.id} />
                                <ConfirmButton
                                  className="text-[10.5px] font-medium text-rose-300 hover:text-rose-200"
                                  message="Revoke this delegation? The child will lose the inherited scope immediately."
                                >
                                  Revoke
                                </ConfirmButton>
                              </form>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel className="p-5">
              <SectionHeader title="Narrowing rules" description="Enforced when a delegation is created and on every request." />
              <ul className="mt-3 space-y-2 text-[11px] leading-5 text-slate-500">
                <li>• Delegated actions and resources must be a subset of the parent&apos;s live policy.</li>
                <li>• A delegated amount ceiling may not exceed the parent&apos;s per-action ceiling.</li>
                <li>• A delegation may not outlive the parent authority&apos;s expiry.</li>
                <li>• One live parent per child; revoking the parent policy cascades.</li>
                <li>• Parent budgets are enforced across the parent and all delegated children.</li>
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
