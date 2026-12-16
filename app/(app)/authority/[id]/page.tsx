import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  Cpu,
  FileClock,
  GitBranch,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { loadUsageForAgents } from "@/lib/authority/loader";
import { formatCompact, formatCurrency, formatDateTime, formatRelative, humanize, isExpired } from "@/lib/app/format";
import {
  Badge,
  DemoBadge,
  EmptyState,
  Meter,
  PageHeader,
  Panel,
  SectionHeader,
  tdClass,
  thClass,
  type Tone,
} from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { revokePolicy } from "../actions";

export const metadata: Metadata = { title: "Authority detail · CREATE" };

type PolicyRow = {
  id: string;
  agent_id: string;
  principal_user_id: string | null;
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
  agents: { id: string; display_name: string; external_id: string; status: string } | { id: string; display_name: string; external_id: string; status: string }[] | null;
};

type VersionRow = {
  id: string;
  version: number;
  allowed_actions: string[] | null;
  allowed_resources: string[] | null;
  max_amount: number | null;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  expires_at: string;
  revoked_at: string | null;
  change_reason: string | null;
  created_at: string;
};

type DelegationRow = {
  id: string;
  child_agent_id: string;
  delegated_actions: string[] | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

function relationAgent(row: PolicyRow) {
  if (!row.agents) return null;
  return Array.isArray(row.agents) ? (row.agents[0] ?? null) : row.agents;
}

export default async function AuthorityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: policyData } = await supabase
    .from("authority_policies")
    .select(
      "id, agent_id, principal_user_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, is_demo, created_at, updated_at, agents ( id, display_name, external_id, status )",
    )
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();

  const policy = (policyData as PolicyRow | null) ?? null;
  if (!policy) notFound();

  const agent = relationAgent(policy);

  const [versionsRes, delegationsRes, decisionsRes] = await Promise.all([
    supabase
      .from("authority_policy_versions")
      .select(
        "id, version, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, change_reason, created_at",
      )
      .eq("workspace_id", workspaceId)
      .eq("policy_id", policy.id)
      .order("version", { ascending: false }),
    supabase
      .from("agent_delegations")
      .select("id, child_agent_id, delegated_actions, expires_at, revoked_at, created_at")
      .eq("workspace_id", workspaceId)
      .eq("parent_policy_id", policy.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("authority_decisions")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("policy_id", policy.id),
  ]);

  const versions = (versionsRes.data as VersionRow[] | null) ?? [];
  const delegations = (delegationsRes.data as DelegationRow[] | null) ?? [];
  const decisionCount = decisionsRes.count ?? 0;

  const childIds = delegations.map((row) => row.child_agent_id);
  const { data: childData } = childIds.length
    ? await supabase.from("agents").select("id, display_name").eq("workspace_id", workspaceId).in("id", childIds)
    : { data: [] as { id: string; display_name: string }[] };
  const childNames = new Map(((childData as { id: string; display_name: string }[] | null) ?? []).map((row) => [row.id, row.display_name]));

  const usage = await loadUsageForAgents(
    supabase,
    workspaceId,
    [policy.agent_id, ...childIds],
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  );

  const live = !policy.revoked_at && !isExpired(policy.expires_at);
  const status: { label: string; tone: Tone } = policy.revoked_at
    ? { label: "Revoked", tone: "danger" }
    : isExpired(policy.expires_at)
      ? { label: "Expired", tone: "danger" }
      : { label: "Live", tone: "success" };

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/authority" className="hover:text-slate-300">
          Authority
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="truncate text-slate-400">{policy.name}</span>
      </nav>

      <PageHeader
        eyebrow={`Human authority · v${policy.current_version}`}
        title={policy.name}
        description={
          agent
            ? `Granted to ${agent.display_name}. Scope, budgets and expiry are enforced on every request.`
            : "Granted to an agent that no longer exists."
        }
        actions={
          <>
            <Link href={`/audit?policy=${policy.id}`} className="btn btn-secondary">
              <FileClock className="h-3.5 w-3.5" />
              Evidence
            </Link>
            {live ? (
              <Link href={`/authority/${policy.id}/edit`} className="btn btn-secondary">
                <Pencil className="h-3.5 w-3.5" />
                Amend
              </Link>
            ) : null}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          <Panel className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={status.tone}>{status.label}</Badge>
              <Badge tone="accent">Version {policy.current_version}</Badge>
              {policy.is_demo ? <DemoBadge /> : null}
              <span className="ml-auto text-[11px] text-slate-600">{decisionCount} decisions recorded</span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Agent</p>
                {agent ? (
                  <Link href={`/agents/${agent.id}`} className="mt-1.5 block text-[12.5px] text-slate-200 hover:text-cyan-200">
                    {agent.display_name}
                    <span className="mt-0.5 block font-mono text-[10.5px] text-slate-600">{agent.external_id}</span>
                  </Link>
                ) : (
                  <p className="mt-1.5 text-[12px] text-slate-600">Deleted agent</p>
                )}
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Principal</p>
                <p className="mt-1.5 text-[12.5px] text-slate-200">
                  {policy.principal_user_id === context.user.id ? "You" : "A workspace member"}
                </p>
                <p className="mt-0.5 text-[10.5px] text-slate-600">Recorded human grantor</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Granted</p>
                <p className="mt-1.5 text-[12.5px] text-slate-200">{formatDateTime(policy.created_at)}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Expires</p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] text-slate-200">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                  {formatDateTime(policy.expires_at)}
                </p>
                <p className="mt-0.5 text-[10.5px] text-slate-600">
                  {policy.revoked_at
                    ? `Revoked ${formatRelative(policy.revoked_at)}`
                    : isExpired(policy.expires_at)
                      ? "Expired — no further actions are authorized"
                      : `Expires ${formatRelative(policy.expires_at)}`}
                </p>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <SectionHeader title="Boundaries" description="Both the per-action ceiling and the cumulative budgets are enforced." />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Meter
                label="Spending budget (30d)"
                used={usage.amount ?? 0}
                limit={policy.budget_amount === null ? null : Number(policy.budget_amount)}
                format={(value) => formatCurrency(value)}
              />
              <Meter
                label="Token budget (30d)"
                used={usage.tokens ?? 0}
                limit={policy.max_tokens === null ? null : Number(policy.max_tokens)}
                format={(value) => formatCompact(value)}
              />
              <Meter
                label="Compute budget (30d)"
                used={usage.computeSeconds ?? 0}
                limit={policy.max_compute_seconds === null ? null : Number(policy.max_compute_seconds)}
                format={(value) => `${formatCompact(value)}s`}
              />
              <Meter
                label="Tool calls (30d)"
                used={usage.toolCalls ?? 0}
                limit={policy.max_tool_calls === null ? null : Number(policy.max_tool_calls)}
                format={(value) => formatCompact(value)}
              />
            </div>
            <div className="mt-4 grid gap-3 border-t border-white/[0.06] pt-4 sm:grid-cols-3">
              <Fact icon={CircleDollarSign} label="Per-action ceiling" value={policy.max_amount === null ? "None" : formatCurrency(Number(policy.max_amount))} />
              <Fact icon={Cpu} label="Compute model" value="Cumulative seconds" />
              <Fact icon={Wrench} label="Tool policy" value={policy.max_tool_calls === null ? "Unbudgeted" : "Budgeted"} />
            </div>
            <p className="mt-3 text-[10.5px] leading-4 text-slate-600">
              Usage sums allowed telemetry for the agent and its delegated children over the last 30 days. The gateway checks
              live usage at decision time; this panel is an operator view, not the enforcement source.
            </p>
          </Panel>

          <Panel className="p-5">
            <SectionHeader title="Scope" description="The actions and resources a human has authorized." />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Actions</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(policy.allowed_actions ?? []).map((action) => (
                    <Badge key={action}>{humanize(action)}</Badge>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">Resources</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(policy.allowed_resources ?? []).map((resource) => (
                    <Badge key={resource}>{humanize(resource)}</Badge>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="p-5">
              <SectionHeader title="Version history" description="Immutable lineage. Every amendment adds a row rather than overwriting history." />
            </div>
            {versions.length === 0 ? (
              <div className="px-5 pb-5">
                <EmptyState icon={FileClock} title="No version rows" description="Version history is written when authority is granted or amended." compact />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="data">
                  <thead>
                    <tr>
                      <th className={thClass}>Version</th>
                      <th className={thClass}>Change</th>
                      <th className={thClass}>Scope</th>
                      <th className={thClass}>Expiry</th>
                      <th className={thClass}>Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {versions.map((version) => (
                      <tr key={version.id}>
                        <td className={tdClass}>
                          <Badge tone={version.version === policy.current_version ? "accent" : "neutral"}>v{version.version}</Badge>
                          {version.revoked_at ? (
                            <p className="mt-1 text-[10px] text-rose-200/80">revoked</p>
                          ) : null}
                        </td>
                        <td className={tdClass}>
                          <span className="text-[12px] text-slate-300">{version.change_reason ?? "—"}</span>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[11px] text-slate-400">
                            {(version.allowed_actions ?? []).length} actions · {(version.allowed_resources ?? []).length} resources
                          </span>
                          <p className="text-[10px] text-slate-600">
                            Spend {version.budget_amount === null ? "—" : formatCurrency(Number(version.budget_amount))} · tokens{" "}
                            {version.max_tokens === null ? "—" : formatCompact(Number(version.max_tokens))}
                          </p>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[11px] text-slate-400">{formatDateTime(version.expires_at)}</span>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[11px] text-slate-600">{formatRelative(version.created_at)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel className="p-5">
            <SectionHeader title="Delegated under this authority" description="Child agents inheriting a narrowed scope." />
            {delegations.length === 0 ? (
              <p className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 text-[11px] text-slate-600">
                No delegations reference this policy.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {delegations.map((delegation) => (
                  <li key={delegation.id} className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                    <Link
                      href={`/agents/${delegation.child_agent_id}`}
                      className="flex items-center justify-between gap-2 text-[12px] text-slate-200 hover:text-cyan-200"
                    >
                      <span className="truncate">{childNames.get(delegation.child_agent_id) ?? "Unknown agent"}</span>
                      <GitBranch className="h-3 w-3 shrink-0 text-slate-600" />
                    </Link>
                    <p className="mt-1 text-[10px] text-slate-600">
                      {(delegation.delegated_actions ?? []).length} actions ·{" "}
                      {delegation.revoked_at ? "revoked" : delegation.expires_at ? `expires ${formatRelative(delegation.expires_at)}` : "no expiry"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/delegation/new?parent=${policy.agent_id}&policy=${policy.id}`} className="btn btn-secondary mt-4 w-full">
              <GitBranch className="h-3.5 w-3.5" />
              Delegate authority
            </Link>
          </Panel>

          {live ? (
            <Panel className="p-5">
              <SectionHeader title="Restrict or revoke" description="Revocation takes effect immediately and cascades to delegations." />
              <p className="mt-3 text-[11px] leading-5 text-slate-600">
                Revoking marks this authority invalid. Any request through the gateway will be denied with
                <span className="font-mono text-[10px] text-slate-400"> AUTHORITY_REVOKED</span>. Delegations derived from this
                policy are revoked as well.
              </p>
              <form action={revokePolicy} className="mt-4">
                <input type="hidden" name="policyId" value={policy.id} />
                <ConfirmButton message="Revoke this authority? Delegations derived from it will also be revoked, and the agent's next requests will be denied.">
                  <ShieldOff className="h-3.5 w-3.5" />
                  Revoke authority
                </ConfirmButton>
              </form>
            </Panel>
          ) : (
            <Panel className="p-5">
              <div className="flex items-center gap-2 text-[12px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                This grant is no longer live. Grant new authority to resume governed operations.
              </div>
              <Link href={`/authority/new?agent=${policy.agent_id}`} className="btn btn-secondary mt-3 w-full">
                Grant new authority
              </Link>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 h-3.5 w-3.5 text-slate-600" />
      <div>
        <p className="text-[10px] text-slate-600">{label}</p>
        <p className="text-[11.5px] text-slate-300">{value}</p>
      </div>
    </div>
  );
}
