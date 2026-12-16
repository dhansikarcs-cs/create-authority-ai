import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight, FileClock } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/ui";
import { PolicyForm } from "../../policy-form";

export const metadata: Metadata = { title: "Amend authority · CREATE" };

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
  agents: { display_name: string } | { display_name: string }[] | null;
};

function agentName(row: PolicyRow): string {
  if (!row.agents) return "Unknown agent";
  const value = Array.isArray(row.agents) ? row.agents[0] : row.agents;
  return value?.display_name ?? "Unknown agent";
}

export default async function AmendAuthorityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireWorkspace();
  const supabase = await createClient();

  const { data } = await supabase
    .from("authority_policies")
    .select(
      "id, agent_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, agents ( display_name )",
    )
    .eq("workspace_id", context.workspace.id)
    .eq("id", id)
    .maybeSingle();

  const policy = (data as PolicyRow | null) ?? null;
  if (!policy) notFound();
  if (policy.revoked_at) redirect(`/authority/${policy.id}`);

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/authority" className="hover:text-slate-300">
          Authority
        </Link>
        <ChevronRight className="h-3 w-3" />
        <Link href={`/authority/${policy.id}`} className="max-w-[160px] truncate hover:text-slate-300">
          {policy.name}
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-slate-400">Amend</span>
      </nav>

      <PageHeader
        eyebrow={`Human authority · v${policy.current_version} → v${policy.current_version + 1}`}
        title="Amend authority"
        description={`Update the scope and budgets for ${agentName(policy)}. Saving writes a new immutable version; the previous version remains in the lineage.`}
        actions={
          <Link href={`/authority/${policy.id}`} className="btn btn-secondary">
            <FileClock className="h-3.5 w-3.5" />
            View history
          </Link>
        }
      />

      <Panel className="p-6">
        <PolicyForm
          mode="amend"
          policyId={policy.id}
          agents={[]}
          defaults={{
            name: policy.name,
            allowedActions: policy.allowed_actions ?? [],
            allowedResources: policy.allowed_resources ?? [],
            maxAmount: policy.max_amount === null ? null : Number(policy.max_amount),
            budgetAmount: policy.budget_amount === null ? null : Number(policy.budget_amount),
            maxTokens: policy.max_tokens === null ? null : Number(policy.max_tokens),
            maxComputeSeconds: policy.max_compute_seconds === null ? null : Number(policy.max_compute_seconds),
            maxToolCalls: policy.max_tool_calls === null ? null : Number(policy.max_tool_calls),
            expiresAt: policy.expires_at,
          }}
        />
      </Panel>
    </div>
  );
}
