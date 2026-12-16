import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, GitBranch } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { DelegationForm, type ParentOption } from "./delegation-form";

export const metadata: Metadata = { title: "Create delegation · CREATE" };

export default async function NewDelegationPage({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string; policy?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();

  const [agentsRes, policiesRes, delegationsRes] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("authority_policies")
      .select("id, agent_id, name, allowed_actions, allowed_resources, max_amount, expires_at")
      .eq("workspace_id", context.workspace.id)
      .is("revoked_at", null),
    supabase
      .from("agent_delegations")
      .select("child_agent_id")
      .eq("workspace_id", context.workspace.id)
      .is("revoked_at", null),
  ]);

  const agents = (agentsRes.data as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? [];
  const policies = (policiesRes.data as
    | {
        id: string;
        agent_id: string;
        name: string;
        allowed_actions: string[] | null;
        allowed_resources: string[] | null;
        max_amount: number | null;
        expires_at: string;
      }[]
    | null) ?? [];
  const delegatedChildren = new Set(
    ((delegationsRes.data as { child_agent_id: string }[] | null) ?? []).map((row) => row.child_agent_id),
  );

  const policyByAgent = new Map(policies.map((policy) => [policy.agent_id, policy]));
  const parents: ParentOption[] = agents
    .filter((agent) => agent.status !== "revoked" && policyByAgent.has(agent.id))
    .map((agent) => {
      const policy = policyByAgent.get(agent.id)!;
      return {
        id: agent.id,
        displayName: agent.display_name,
        policyId: policy.id,
        policyName: policy.name,
        allowedActions: policy.allowed_actions ?? [],
        allowedResources: policy.allowed_resources ?? [],
        maxAmount: policy.max_amount === null ? null : Number(policy.max_amount),
        expiresAt: policy.expires_at,
      };
    });

  const children = agents
    .filter((agent) => agent.status !== "revoked" && !delegatedChildren.has(agent.id))
    .map((agent) => ({ id: agent.id, displayName: agent.display_name, externalId: agent.external_id }));

  const preselect = params.parent && parents.some((parent) => parent.id === params.parent) ? params.parent : undefined;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/delegation" className="hover:text-slate-300">
          Delegation
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-slate-400">Delegate</span>
      </nav>

      <PageHeader
        eyebrow="Agent intelligence"
        title="Delegate authority"
        description="Extend a narrowed subset of a parent's live authority to a child agent. The engine rejects any delegation that exceeds its parent."
      />

      {parents.length === 0 || children.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={GitBranch}
            title={parents.length === 0 ? "No agent has live authority to delegate" : "No eligible child agents"}
            description={
              parents.length === 0
                ? "Grant authority to a parent agent first. Delegation narrows an existing human grant; it cannot create one."
                : "Every eligible agent already inherits authority, or there is no other agent to receive it."
            }
            action={
              <Link href={parents.length === 0 ? "/authority/new" : "/agents/new"} className="btn btn-primary">
                {parents.length === 0 ? "Grant authority" : "Register an agent"}
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <Panel className="p-6">
            <DelegationForm parents={parents} childAgents={children} defaultParentId={preselect} />
          </Panel>

          <Panel className="p-5">
            <h2 className="text-sm font-semibold text-white">What a child can never do</h2>
            <ul className="mt-4 space-y-2.5 text-[11.5px] leading-5 text-slate-500">
              <li>• Hold an action or resource its parent does not hold.</li>
              <li>• Receive a larger per-action ceiling than its parent.</li>
              <li>• Outlive its parent&apos;s expiry.</li>
              <li>• Escape the parent&apos;s cumulative budget, which covers all delegated children.</li>
              <li>• Keep acting after either the delegation or parent authority is revoked.</li>
            </ul>
            <p className="mt-4 border-t border-white/[0.06] pt-4 text-[10.5px] leading-4 text-slate-600">
              A child with its own direct policy is further constrained to the intersection of that policy and the delegated
              scope.
            </p>
          </Panel>
        </div>
      )}
    </div>
  );
}
