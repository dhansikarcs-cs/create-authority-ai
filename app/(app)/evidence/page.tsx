import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileWarning,
  GitBranch,
  Link2Off,
  ShieldOff,
  ShieldQuestion,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatRelative, isExpired } from "@/lib/app/format";
import { Badge, EmptyState, PageHeader, Panel, SectionHeader, tdClass, thClass, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Evidence integrity · CREATE" };

const DAY = 24 * 60 * 60 * 1000;

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  current_version: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  agents: { display_name: string } | { display_name: string }[] | null;
};

type DelegationRow = {
  id: string;
  parent_agent_id: string;
  child_agent_id: string;
  parent_policy_id: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

type DecisionRow = {
  id: string;
  policy_id: string | null;
  policy_version: number | null;
  allowed: boolean;
  decision_code: string;
  created_at: string;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function agentName(value: PolicyRow["agents"]): string {
  if (!value) return "Unknown agent";
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? "Unknown agent";
}

function decisionAgent(value: DecisionRow["agents"]): string {
  if (!value) return "Unknown agent";
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? "Unknown agent";
}

interface Finding {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  icon: typeof FileWarning;
  title: string;
  description: string;
  count: number;
  href: string;
  hrefLabel: string;
  samples: string[];
}

const SEVERITY_TONE: Record<Finding["severity"], Tone> = {
  critical: "danger",
  high: "warning",
  medium: "info",
  low: "neutral",
};

export default async function EvidencePage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [policiesRes, versionsRes, delegationsRes, agentsRes, decisionsRes] = await Promise.all([
    supabase
      .from("authority_policies")
      .select("id, agent_id, name, current_version, expires_at, revoked_at, created_at, agents ( display_name )")
      .eq("workspace_id", workspaceId),
    supabase
      .from("authority_policy_versions")
      .select("policy_id, version, created_at")
      .eq("workspace_id", workspaceId),
    supabase
      .from("agent_delegations")
      .select("id, parent_agent_id, child_agent_id, parent_policy_id, expires_at, revoked_at, created_at")
      .eq("workspace_id", workspaceId),
    supabase.from("agents").select("id, display_name, status").eq("workspace_id", workspaceId),
    supabase
      .from("authority_decisions")
      .select("id, policy_id, policy_version, allowed, decision_code, created_at, agents ( display_name )")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const versions = (versionsRes.data as { policy_id: string; version: number; created_at: string }[] | null) ?? [];
  const delegations = (delegationsRes.data as DelegationRow[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; display_name: string; status: string }[] | null) ?? [];
  const decisions = (decisionsRes.data as DecisionRow[] | null) ?? [];

  const policyById = new Map(policies.map((policy) => [policy.id, policy]));
  const versionsByPolicy = new Map<string, { version: number; created_at: string }[]>();
  for (const version of versions) {
    const list = versionsByPolicy.get(version.policy_id) ?? [];
    list.push(version);
    versionsByPolicy.set(version.policy_id, list);
  }

  // ---- Integrity checks (all derived from stored rows) ----

  const policiesWithoutVersions = policies.filter((policy) => (versionsByPolicy.get(policy.id)?.length ?? 0) === 0);

  const versionMismatch = policies.filter((policy) => {
    const list = versionsByPolicy.get(policy.id) ?? [];
    if (list.length === 0) return false;
    const max = Math.max(...list.map((version) => version.version));
    return max !== policy.current_version;
  });

  const liveDelegations = delegations.filter((edge) => !edge.revoked_at);

  const orphanDelegations = liveDelegations.filter((edge) => edge.parent_policy_id && !policyById.has(edge.parent_policy_id));

  const delegationsOnDeadPolicy = liveDelegations.filter((edge) => {
    if (!edge.parent_policy_id) return false;
    const policy = policyById.get(edge.parent_policy_id);
    if (!policy) return false;
    return Boolean(policy.revoked_at) || isExpired(policy.expires_at);
  });

  const delegationsOutlivingParent = liveDelegations.filter((edge) => {
    if (!edge.expires_at || !edge.parent_policy_id) return false;
    const policy = policyById.get(edge.parent_policy_id);
    if (!policy) return false;
    return Date.parse(edge.expires_at) > Date.parse(policy.expires_at);
  });

  const uncoveredAgents = agents.filter(
    (agent) =>
      agent.status === "active" &&
      !policies.some((policy) => policy.agent_id === agent.id && !policy.revoked_at && !isExpired(policy.expires_at)) &&
      !liveDelegations.some((edge) => edge.child_agent_id === agent.id),
  );

  const decisionsWithoutLineage = decisions.filter((decision) => !decision.policy_id);

  const decisionsWithUnknownPolicy = decisions.filter(
    (decision) => decision.policy_id && !policyById.has(decision.policy_id),
  );

  const decisionsWithUnknownVersion = decisions.filter((decision) => {
    if (!decision.policy_id || decision.policy_version === null) return false;
    const list = versionsByPolicy.get(decision.policy_id) ?? [];
    if (list.length === 0) return false;
    return !list.some((version) => version.version === decision.policy_version);
  });

  const stalePolicies = policies.filter((policy) => {
    if (policy.revoked_at || isExpired(policy.expires_at)) return false;
    const list = versionsByPolicy.get(policy.id) ?? [];
    const last = list.length > 0 ? Math.max(...list.map((version) => version.created_at ? Date.parse(version.created_at) : 0)) : Date.parse(policy.created_at);
    return Number.isFinite(last) && Date.now() - last > 90 * DAY;
  });

  const findings: Finding[] = [
    {
      id: "missing-versions",
      severity: "critical",
      icon: FileWarning,
      title: "Policies without version lineage",
      description:
        "Each grant and amendment must write an immutable version row. A policy with no versions cannot be proved against at a point in time.",
      count: policiesWithoutVersions.length,
      href: "/authority",
      hrefLabel: "Review authority",
      samples: policiesWithoutVersions.slice(0, 4).map((policy) => `${policy.name} · ${agentName(policy.agents)}`),
    },
    {
      id: "version-mismatch",
      severity: "critical",
      icon: Link2Off,
      title: "Live version drifts from version history",
      description:
        "The policy's current_version must match the highest recorded version row. A mismatch means the live policy and its evidence disagree.",
      count: versionMismatch.length,
      href: "/authority",
      hrefLabel: "Review authority",
      samples: versionMismatch.slice(0, 4).map((policy) => `${policy.name} · live v${policy.current_version}`),
    },
    {
      id: "dead-policy-delegations",
      severity: "high",
      icon: GitBranch,
      title: "Live delegations resting on a dead policy",
      description:
        "A delegation should be revoked when the policy it inherits is revoked or expires. A live edge on a dead parent is contradictory lineage.",
      count: delegationsOnDeadPolicy.length,
      href: "/delegation",
      hrefLabel: "Review delegation",
      samples: delegationsOnDeadPolicy
        .slice(0, 4)
        .map((edge) => `Parent policy ${edge.parent_policy_id?.slice(0, 8) ?? "—"} · child ${edge.child_agent_id.slice(0, 8)}`),
    },
    {
      id: "orphan-delegations",
      severity: "high",
      icon: Link2Off,
      title: "Delegations pointing at a missing policy",
      description: "The parent policy referenced by these delegations no longer exists, so their scope cannot be verified.",
      count: orphanDelegations.length,
      href: "/delegation",
      hrefLabel: "Review delegation",
      samples: orphanDelegations.slice(0, 4).map((edge) => `Missing policy ${edge.parent_policy_id?.slice(0, 8)}`),
    },
    {
      id: "outliving",
      severity: "medium",
      icon: AlertTriangle,
      title: "Delegations outliving their parent",
      description:
        "A child delegation may never outlive the authority it inherits. These edges extend beyond the parent's expiry.",
      count: delegationsOutlivingParent.length,
      href: "/delegation",
      hrefLabel: "Review delegation",
      samples: delegationsOutlivingParent
        .slice(0, 4)
        .map((edge) => `Expires ${formatDateTime(edge.expires_at)} · parent ${edge.parent_policy_id?.slice(0, 8)}`),
    },
    {
      id: "uncovered",
      severity: "high",
      icon: ShieldQuestion,
      title: "Active agents with no live authority",
      description: "Active agents must resolve either a direct live policy or a live delegation, or their actions cannot be verified.",
      count: uncoveredAgents.length,
      href: "/authority/new",
      hrefLabel: "Grant authority",
      samples: uncoveredAgents.slice(0, 4).map((agent) => agent.display_name),
    },
    {
      id: "decision-no-policy",
      severity: "low",
      icon: FileCheck2,
      title: "Decisions recorded without a policy",
      description:
        "Most of these are denials for agents with no authority, which is correct. They are listed so the absence of lineage is explicit rather than silent.",
      count: decisionsWithoutLineage.length,
      href: "/audit?kind=decisions",
      hrefLabel: "Review decisions",
      samples: decisionsWithoutLineage.slice(0, 4).map((decision) => `${decisionAgent(decision.agents)} · ${decision.decision_code}`),
    },
    {
      id: "decision-unknown-policy",
      severity: "high",
      icon: Link2Off,
      title: "Decisions referencing a deleted policy",
      description: "A decision must be traceable to the policy that produced it. These rows point at a policy that no longer exists.",
      count: decisionsWithUnknownPolicy.length,
      href: "/audit?kind=decisions",
      hrefLabel: "Review decisions",
      samples: decisionsWithUnknownPolicy
        .slice(0, 4)
        .map((decision) => `Policy ${decision.policy_id?.slice(0, 8)} · ${formatRelative(decision.created_at)}`),
    },
    {
      id: "decision-unknown-version",
      severity: "medium",
      icon: FileWarning,
      title: "Decisions referencing an unrecorded version",
      description:
        "The policy version a decision cites should exist in version history. Otherwise the exact scope at decision time cannot be reconstructed.",
      count: decisionsWithUnknownVersion.length,
      href: "/audit?kind=decisions",
      hrefLabel: "Review decisions",
      samples: decisionsWithUnknownVersion
        .slice(0, 4)
        .map((decision) => `v${decision.policy_version ?? "—"} · ${formatRelative(decision.created_at)}`),
    },
    {
      id: "stale",
      severity: "medium",
      icon: AlertTriangle,
      title: "Live policies not reassessed in 90 days",
      description:
        "Authority should be revisited while it is live. Long-lived grants without a recent version are a governance risk, not necessarily a breach.",
      count: stalePolicies.length,
      href: "/lifecycle",
      hrefLabel: "Open lifecycle",
      samples: stalePolicies.slice(0, 4).map((policy) => `${policy.name} · ${agentName(policy.agents)}`),
    },
  ];

  const activeFindings = findings.filter((finding) => finding.count > 0);
  const critical = activeFindings.filter((finding) => finding.severity === "critical").length;
  const high = activeFindings.filter((finding) => finding.severity === "high").length;

  const checked =
    policies.length +
    versions.length +
    delegations.length +
    decisions.length;

  const overall: { label: string; tone: Tone; detail: string } =
    activeFindings.length === 0
      ? { label: "Integrity checks passed", tone: "success", detail: "No lineage gaps or contradictions were detected." }
      : critical > 0
        ? { label: "Critical lineage gaps", tone: "danger", detail: `${critical} critical finding${critical === 1 ? "" : "s"} need attention.` }
        : { label: "Lineage needs review", tone: "warning", detail: `${high} high-severity finding${high === 1 ? "" : "s"} detected.` };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human authority"
        title="Evidence integrity"
        description="A continuous check that authority, decision and delegation records still line up. These are computed from stored rows — no external attestation is implied."
        actions={
          <Link href="/audit" className="btn btn-secondary">
            <FileCheck2 className="h-3.5 w-3.5" />
            Audit centre
          </Link>
        }
      />

      <Panel
        className={
          overall.tone === "success"
            ? "flex flex-col gap-3 border-emerald-400/20 bg-emerald-400/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between"
            : overall.tone === "danger"
              ? "flex flex-col gap-3 border-rose-400/20 bg-rose-400/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between"
              : "flex flex-col gap-3 border-amber-400/20 bg-amber-400/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between"
        }
      >
        <div className="flex items-start gap-3">
          <span
            className={
              overall.tone === "success"
                ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-400/[0.08]"
                : overall.tone === "danger"
                  ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-400/[0.08]"
                  : "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/[0.08]"
            }
          >
            {overall.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-200" />
            ) : (
              <AlertTriangle className={`h-4 w-4 ${overall.tone === "danger" ? "text-rose-200" : "text-amber-200"}`} />
            )}
          </span>
          <div>
            <p className="text-sm font-medium text-white">{overall.label}</p>
            <p className="mt-0.5 text-xs text-slate-500">{overall.detail}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge tone={overall.tone}>{checked} rows checked</Badge>
          <Badge tone="neutral">{policies.length} policies</Badge>
          <Badge tone="neutral">{delegations.length} delegations</Badge>
          <Badge tone="neutral">{decisions.length} decisions</Badge>
        </div>
      </Panel>

      {activeFindings.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={CheckCircle2}
            title="No integrity findings"
            description="Every live policy has version lineage, every delegation rests on a live policy, and every decision cites a known policy version. As records grow, this check runs again on load."
            action={
              <Link href="/audit" className="btn btn-secondary">
                Inspect the evidence
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-4">
          {activeFindings.map((finding) => {
            const Icon = finding.icon;
            return (
              <Panel key={finding.id} className="p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                      <Icon className="h-4 w-4 text-slate-400" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[13px] font-medium text-slate-100">{finding.title}</h3>
                        <Badge tone={SEVERITY_TONE[finding.severity]}>{finding.severity}</Badge>
                        <span className="text-[11px] text-slate-500">{finding.count} affected</span>
                      </div>
                      <p className="mt-1 max-w-2xl text-[11.5px] leading-5 text-slate-500">{finding.description}</p>
                    </div>
                  </div>
                  <Link href={finding.href} className="btn btn-secondary shrink-0">
                    {finding.hrefLabel}
                  </Link>
                </div>
                {finding.samples.length > 0 ? (
                  <ul className="mt-3 space-y-1 border-t border-white/[0.06] pt-3">
                    {finding.samples.map((sample, index) => (
                      <li key={`${finding.id}-${index}`} className="text-[10.5px] text-slate-600">
                        {sample}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Panel>
            );
          })}
        </div>
      )}

      <Panel className="overflow-hidden">
        <div className="p-5">
          <SectionHeader
            title="Check coverage"
            description="What each check reads, so the result is auditable rather than a black box."
          />
        </div>
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th className={thClass}>Check</th>
                <th className={thClass}>Source</th>
                <th className={thClass}>Result</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Version lineage", "authority_policies ↔ authority_policy_versions", findings[0].count === 0 && findings[1].count === 0],
                ["Delegation coherence", "agent_delegations ↔ authority_policies", findings[2].count === 0 && findings[3].count === 0 && findings[4].count === 0],
                ["Authority coverage", "agents ↔ live policies / delegations", findings[5].count === 0],
                ["Decision traceability", "authority_decisions ↔ policy versions", findings[7].count === 0 && findings[8].count === 0],
                ["Reassessment recency", "authority_policy_versions timestamps", findings[9].count === 0],
              ].map(([label, source, passed]) => (
                <tr key={String(label)}>
                  <td className={tdClass}>
                    <span className="text-[12px] text-slate-200">{label}</span>
                  </td>
                  <td className={tdClass}>
                    <span className="font-mono text-[10px] text-slate-500">{source}</span>
                  </td>
                  <td className={tdClass}>
                    {passed ? (
                      <Badge tone="success">
                        <CheckCircle2 className="h-3 w-3" /> Passed
                      </Badge>
                    ) : (
                      <Badge tone="danger">
                        <ShieldOff className="h-3 w-3" /> Findings
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <p className="text-[11px] leading-5 text-slate-600">
        Scope note: integrity here means internal consistency of CREATE&apos;s own records. It does not attest to activity on
        external platforms, and it does not replace a third-party audit.
      </p>
    </div>
  );
}
