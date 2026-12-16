import type { Metadata } from "next";
import Link from "next/link";
import { Bot, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { VerificationConsole, type VerifyAgent } from "./verification-console";

export const metadata: Metadata = { title: "Manual check · CREATE" };

type AgentRow = {
  id: string;
  display_name: string;
  external_id: string;
  status: "active" | "paused" | "revoked";
};

type PolicyRow = {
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
  current_version: number;
};

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();

  const [agentsRes, policiesRes] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("authority_policies")
      .select(
        "agent_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, current_version",
      )
      .eq("workspace_id", context.workspace.id)
      .is("revoked_at", null),
  ]);

  const agents = (agentsRes.data as AgentRow[] | null) ?? [];
  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const policyByAgent = new Map(policies.map((policy) => [policy.agent_id, policy]));

  const models: VerifyAgent[] = agents.map((agent) => {
    const policy = policyByAgent.get(agent.id) ?? null;
    return {
      id: agent.id,
      displayName: agent.display_name,
      externalId: agent.external_id,
      status: agent.status,
      policy: policy
        ? {
            name: policy.name,
            version: policy.current_version,
            allowedActions: policy.allowed_actions ?? [],
            allowedResources: policy.allowed_resources ?? [],
            maxAmount: policy.max_amount === null ? null : Number(policy.max_amount),
            budgetAmount: policy.budget_amount === null ? null : Number(policy.budget_amount),
            maxTokens: policy.max_tokens === null ? null : Number(policy.max_tokens),
            maxComputeSeconds: policy.max_compute_seconds === null ? null : Number(policy.max_compute_seconds),
            maxToolCalls: policy.max_tool_calls === null ? null : Number(policy.max_tool_calls),
            expiresAt: policy.expires_at,
          }
        : null,
    };
  });

  const preselect = params.agent && agents.some((agent) => agent.id === params.agent) ? params.agent : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Manual test"
        title="Manual authority check"
        description="Manually submit an action to test a policy. This is a test console — for automatic, always-on monitoring connect your agent through the gateway so every action is checked and recorded in real time."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/integrations" className="btn btn-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Connect agent (automatic)
            </Link>
            <Link href="/audit" className="btn btn-secondary">
              View decisions
            </Link>
          </div>
        }
      />

      {models.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={Bot}
            title="No agents to verify"
            description="Register an agent and grant it authority first. Verification evaluates a real stored policy, not a hardcoded example."
            action={
              <Link href="/agents/new" className="btn btn-primary">
                Register an agent
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
          <Panel className="p-6">
            <VerificationConsole agents={models} defaultAgentId={preselect} />
          </Panel>

          <div className="space-y-4">
            <Panel className="p-5">
              <h2 className="text-sm font-semibold text-white">What is checked</h2>
              <ol className="mt-4 space-y-2.5">
                {[
                  ["Identity", "The request names the agent the policy was granted to."],
                  ["Agent standing", "Paused or revoked agents are denied."],
                  ["Scope", "Action and resource must be explicitly allowed."],
                  ["Delegation", "Every ancestor must allow the action and resource."],
                  ["Budgets", "Cumulative spend, tokens, compute and tool calls."],
                  ["Temporal", "Expiry and revocation are evaluated at request time."],
                ].map(([title, body], index) => (
                  <li key={title} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/10 text-[9px] font-semibold text-slate-500">
                      {index + 1}
                    </span>
                    <p className="text-[11.5px] leading-5 text-slate-500">
                      <span className="text-slate-300">{title}.</span> {body}
                    </p>
                  </li>
                ))}
              </ol>
              <p className="mt-4 border-t border-white/[0.06] pt-4 text-[10.5px] leading-4 text-slate-600">
                Fail closed: if a configured budget has no trusted usage reading, the request is denied rather than assumed
                safe.
              </p>
            </Panel>

            <Panel className="p-5">
              <h2 className="text-sm font-semibold text-white">Manual test vs. automatic monitoring</h2>
              <p className="mt-2 text-[11.5px] leading-5 text-slate-500">
                This console records a one-off decision for testing. For real protection, connect your agent so every action is checked automatically through the CREATE gateway before it runs.
              </p>
              <Link href="/integrations" className="mt-3 inline-flex text-[11px] font-medium text-cyan-200 hover:text-cyan-100">
                Set up automatic monitoring →
              </Link>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
