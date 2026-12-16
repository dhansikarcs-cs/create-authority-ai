import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { PolicyForm } from "../policy-form";

export const metadata: Metadata = { title: "Grant authority · CREATE" };

export default async function NewAuthorityPage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();

  const [agentsRes, policiesRes] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", context.workspace.id)
      .neq("status", "revoked")
      .order("created_at", { ascending: true }),
    supabase
      .from("authority_policies")
      .select("agent_id")
      .eq("workspace_id", context.workspace.id)
      .is("revoked_at", null),
  ]);

  const agents = (agentsRes.data as { id: string; display_name: string; external_id: string; status: string }[] | null) ?? [];
  const covered = new Set(((policiesRes.data as { agent_id: string }[] | null) ?? []).map((row) => row.agent_id));
  const eligible = agents.filter((agent) => !covered.has(agent.id));

  const preselect = params.agent && eligible.some((agent) => agent.id === params.agent) ? params.agent : undefined;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/authority" className="hover:text-slate-300">
          Authority
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-slate-400">Grant</span>
      </nav>

      <PageHeader
        eyebrow="Human authority"
        title="Grant authority"
        description="A human principal assigns purpose, scope, budgets and an expiry. The agent cannot widen this authority on its own."
      />

      {eligible.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={ShieldCheck}
            title={agents.length === 0 ? "Register an agent first" : "Every eligible agent already has live authority"}
            description={
              agents.length === 0
                ? "Authority is bound to an agent identity. Register the agent, then return here to grant it scope."
                : "Amend an existing policy, or register another agent before granting new authority."
            }
            action={
              <Link href={agents.length === 0 ? "/agents/new" : "/authority"} className="btn btn-primary">
                {agents.length === 0 ? "Register an agent" : "View authority"}
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <Panel className="p-6">
            <PolicyForm
              mode="create"
              defaultAgentId={preselect}
              agents={eligible.map((agent) => ({
                id: agent.id,
                displayName: agent.display_name,
                externalId: agent.external_id,
              }))}
            />
          </Panel>

          <div className="space-y-4">
            <Panel className="p-5">
              <h2 className="text-sm font-semibold text-white">How enforcement uses this</h2>
              <ul className="mt-4 space-y-3 text-[11.5px] leading-5 text-slate-500">
                <li>
                  <span className="text-slate-300">Scope.</span> The requested action and resource must both appear in the
                  policy, and every parent delegation, or the request is denied.
                </li>
                <li>
                  <span className="text-slate-300">Budgets.</span> Cumulative spend, tokens, compute and tool calls are checked
                  against recorded usage. A configured budget with unavailable usage fails closed.
                </li>
                <li>
                  <span className="text-slate-300">Temporal.</span> Expiry is evaluated on every request. Revocation is
                  immediate.
                </li>
                <li>
                  <span className="text-slate-300">Lineage.</span> Every amendment creates an immutable version row; decisions
                  record the policy version they used.
                </li>
              </ul>
            </Panel>

            <Panel className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Not a model</p>
              <p className="mt-2 text-[11.5px] leading-5 text-slate-500">
                No LLM evaluates this policy. Authorization is deterministic TypeScript. An AI may propose a policy, but a
                human must grant it and the engine decides each request.
              </p>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
