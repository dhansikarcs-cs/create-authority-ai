import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CircleDashed,
  FileClock,
  Minus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatRelative, isExpired } from "@/lib/app/format";
import { Badge, EmptyState, PageHeader, Panel, SectionHeader, cx, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Authority lifecycle · CREATE" };

const STAGES = [
  { key: "grant", label: "Grant", hint: "A human principal grants scoped authority." },
  { key: "interpret", label: "Interpret", hint: "The grant is compiled into an enforceable policy version." },
  { key: "evaluate", label: "Evaluate", hint: "Requests are checked deterministically against the policy." },
  { key: "monitor", label: "Monitor", hint: "Consumption and denials are recorded against the agent." },
  { key: "reassess", label: "Reassess", hint: "Amendments and recurring outcomes trigger review." },
  { key: "revalidate", label: "Revalidate", hint: "A human confirms the authority still fits the work." },
  { key: "restrict", label: "Restrict / revoke", hint: "Authority is narrowed, expired or revoked when needed." },
] as const;

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  current_version: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  agents: { display_name: string; status: string } | { display_name: string; status: string }[] | null;
};

type StageState = "done" | "active" | "pending" | "failed";

function agentOf(value: PolicyRow["agents"]): { display_name: string; status: string } | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function StageMark({ state }: { state: StageState }) {
  if (state === "done") return <Check className="h-3 w-3 text-emerald-200" />;
  if (state === "failed") return <X className="h-3 w-3 text-rose-200" />;
  if (state === "active") return <CircleDashed className="h-3 w-3 text-sky-200" />;
  return <Minus className="h-3 w-3 text-slate-600" />;
}

const DAY = 24 * 60 * 60 * 1000;

export default async function LifecyclePage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [policiesRes, versionsRes, decisionsRes, alertsRes, usageRes, agentsRes] = await Promise.all([
    supabase
      .from("authority_policies")
      .select(
        "id, agent_id, name, current_version, expires_at, revoked_at, created_at, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, agents ( display_name, status )",
      )
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }),
    supabase
      .from("authority_policy_versions")
      .select("policy_id, version, created_at, change_reason")
      .eq("workspace_id", workspaceId)
      .order("version", { ascending: false }),
    supabase
      .from("authority_decisions")
      .select("policy_id, allowed, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(5000),
    supabase
      .from("alerts")
      .select("policy_id, status, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("usage_events")
      .select("policy_id, created_at")
      .eq("workspace_id", workspaceId)
      .gte("created_at", new Date(Date.now() - 30 * DAY).toISOString())
      .limit(5000),
    supabase.from("agents").select("id, status").eq("workspace_id", workspaceId),
  ]);

  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const versions = (versionsRes.data as { policy_id: string; version: number; created_at: string; change_reason: string | null }[] | null) ?? [];
  const decisions = (decisionsRes.data as { policy_id: string | null; allowed: boolean; created_at: string }[] | null) ?? [];
  const alerts = (alertsRes.data as { policy_id: string | null; status: string; created_at: string }[] | null) ?? [];
  const usage = (usageRes.data as { policy_id: string | null; created_at: string }[] | null) ?? [];
  const agents = (agentsRes.data as { id: string; status: string }[] | null) ?? [];

  const versionsByPolicy = new Map<string, typeof versions>();
  for (const version of versions) {
    const list = versionsByPolicy.get(version.policy_id) ?? [];
    list.push(version);
    versionsByPolicy.set(version.policy_id, list);
  }

  const counts = {
    decisions: new Map<string, number>(),
    lastDecision: new Map<string, { allowed: boolean; created_at: string }>(),
    alerts: new Map<string, number>(),
    usage: new Map<string, number>(),
  };

  for (const decision of decisions) {
    if (!decision.policy_id) continue;
    counts.decisions.set(decision.policy_id, (counts.decisions.get(decision.policy_id) ?? 0) + 1);
    const existing = counts.lastDecision.get(decision.policy_id);
    if (!existing || Date.parse(decision.created_at) > Date.parse(existing.created_at)) {
      counts.lastDecision.set(decision.policy_id, decision);
    }
  }
  for (const alert of alerts) {
    if (!alert.policy_id) continue;
    counts.alerts.set(alert.policy_id, (counts.alerts.get(alert.policy_id) ?? 0) + 1);
  }
  for (const event of usage) {
    if (!event.policy_id) continue;
    counts.usage.set(event.policy_id, (counts.usage.get(event.policy_id) ?? 0) + 1);
  }

  const now = Date.now();
  const summary = {
    total: policies.length,
    live: policies.filter((policy) => !policy.revoked_at && !isExpired(policy.expires_at)).length,
    expiring: policies.filter(
      (policy) => !policy.revoked_at && !isExpired(policy.expires_at) && Date.parse(policy.expires_at) - now < 7 * DAY,
    ).length,
    expired: policies.filter((policy) => !policy.revoked_at && isExpired(policy.expires_at)).length,
    revoked: policies.filter((policy) => Boolean(policy.revoked_at)).length,
  };

  const uncovered = agents.filter(
    (agent) =>
      agent.status === "active" &&
      !policies.some((policy) => policy.agent_id === agent.id && !policy.revoked_at && !isExpired(policy.expires_at)),
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human authority"
        title="Authority lifecycle"
        description="Human-granted authority is not a one-time switch. This page shows where each grant sits across the full lifecycle, using the versions, decisions, telemetry and alerts that actually exist."
        actions={
          <Link href="/authority/new" className="btn btn-primary">
            <ShieldCheck className="h-3.5 w-3.5" />
            Grant authority
          </Link>
        }
      />

      <Panel className="p-5">
        <SectionHeader
          title="The lifecycle"
          description="Every stage below is backed by stored rows, not a checklist a user can tick by hand."
        />
        <ol className="mt-5 grid gap-2 lg:grid-cols-7">
          {STAGES.map((stage, index) => (
            <li key={stage.key} className="relative rounded-lg border border-white/[0.07] bg-white/[0.015] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-slate-600">{String(index + 1).padStart(2, "0")}</span>
                {index < STAGES.length - 1 ? (
                  <ArrowRight className="hidden h-3 w-3 text-slate-700 lg:block" />
                ) : null}
              </div>
              <p className="mt-1.5 text-[12px] font-medium text-slate-200">{stage.label}</p>
              <p className="mt-1 text-[10px] leading-4 text-slate-600">{stage.hint}</p>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="Live grants" value={summary.live} tone="success" />
        <Metric label="Expiring in 7 days" value={summary.expiring} tone={summary.expiring > 0 ? "warning" : "neutral"} />
        <Metric label="Expired" value={summary.expired} tone={summary.expired > 0 ? "danger" : "neutral"} />
        <Metric label="Revoked" value={summary.revoked} tone={summary.revoked > 0 ? "danger" : "neutral"} />
        <Metric label="Active agents uncovered" value={uncovered} tone={uncovered > 0 ? "warning" : "success"} />
      </div>

      {policies.length === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={RefreshCw}
            title="No authority has been granted yet"
            description="The lifecycle begins with a human grant. Register an agent, then assign it scoped authority and budgets."
            action={
              <Link href="/authority/new" className="btn btn-primary">
                Grant authority
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-4">
          {policies.map((policy) => {
            const agent = agentOf(policy.agents);
            const policyVersions = versionsByPolicy.get(policy.id) ?? [];
            const decisionCount = counts.decisions.get(policy.id) ?? 0;
            const lastDecision = counts.lastDecision.get(policy.id) ?? null;
            const alertCount = counts.alerts.get(policy.id) ?? 0;
            const usageCount = counts.usage.get(policy.id) ?? 0;
            const revoked = Boolean(policy.revoked_at);
            const expired = !revoked && isExpired(policy.expires_at);
            const expiringSoon = !revoked && !expired && Date.parse(policy.expires_at) - now < 7 * DAY;

            const states: Record<(typeof STAGES)[number]["key"], StageState> = {
              grant: "done",
              interpret: policyVersions.length > 0 ? "done" : "failed",
              evaluate: decisionCount > 0 ? "done" : "pending",
              monitor: usageCount > 0 || alertCount > 0 ? "done" : "pending",
              reassess: policyVersions.length > 1 ? "done" : decisionCount > 0 ? "active" : "pending",
              revalidate:
                revoked || expired
                  ? "done"
                  : lastDecision
                    ? lastDecision.allowed
                      ? "done"
                      : "failed"
                    : "pending",
              restrict: revoked ? "failed" : expired ? "done" : expiringSoon ? "active" : "pending",
            };

            const lifecycle: { label: string; tone: Tone } = revoked
              ? { label: "Revoked", tone: "danger" }
              : expired
                ? { label: "Expired", tone: "danger" }
                : expiringSoon
                  ? { label: "Expires soon", tone: "warning" }
                  : { label: "Live", tone: "success" };

            return (
              <Panel key={policy.id} className="overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/authority/${policy.id}`} className="text-[13px] font-medium text-slate-100 hover:text-cyan-200">
                        {policy.name}
                      </Link>
                      <Badge tone={lifecycle.tone}>{lifecycle.label}</Badge>
                      <Badge tone="accent">v{policy.current_version}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {agent ? (
                        <Link href={`/agents/${policy.agent_id}`} className="hover:text-cyan-200">
                          {agent.display_name}
                        </Link>
                      ) : (
                        "Unknown agent"
                      )}{" "}
                      · granted {formatRelative(policy.created_at)} · expires {formatDateTime(policy.expires_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 text-[10.5px] text-slate-600">
                    <span>{policyVersions.length} version{policyVersions.length === 1 ? "" : "s"}</span>
                    <span className="text-slate-700">·</span>
                    <span>{decisionCount} decision{decisionCount === 1 ? "" : "s"}</span>
                    <span className="text-slate-700">·</span>
                    <span>{usageCount} event{usageCount === 1 ? "" : "s"}</span>
                  </div>
                </div>

                <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-7">
                  {STAGES.map((stage) => {
                    const state = states[stage.key];
                    return (
                      <div
                        key={stage.key}
                        className={cx(
                          "rounded-lg border p-2.5",
                          state === "failed"
                            ? "border-rose-400/20 bg-rose-400/[0.04]"
                            : state === "active"
                              ? "border-sky-400/20 bg-sky-400/[0.03]"
                              : state === "done"
                                ? "border-emerald-400/15 bg-emerald-400/[0.03]"
                                : "border-white/[0.06] bg-white/[0.01]",
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <StageMark state={state} />
                          <span className="text-[10.5px] font-medium text-slate-300">{stage.label}</span>
                        </div>
                        <p className="mt-1 text-[9.5px] leading-4 text-slate-600">{stageHint(stage.key, state, policyVersions.length, decisionCount, usageCount)}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] px-4 py-3 text-[10.5px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3 w-3" />
                    {revoked
                      ? `Revoked ${formatRelative(policy.revoked_at)}`
                      : expired
                        ? "Past expiry — no further actions are authorized"
                        : `Expires ${formatRelative(policy.expires_at)}`}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileClock className="h-3 w-3" />
                    {policyVersions[0]?.change_reason ?? "Initial grant"}
                  </span>
                  <div className="ml-auto flex items-center gap-3">
                    <Link href={`/authority/${policy.id}`} className="text-cyan-200 hover:text-cyan-100">
                      Open grant
                    </Link>
                    <Link href={`/audit?policy=${policy.id}`} className="text-slate-500 hover:text-slate-300">
                      Evidence
                    </Link>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      <p className="text-[11px] leading-5 text-slate-600">
        Reassessment and revalidation are human responsibilities. CREATE surfaces the evidence that makes them necessary; it
        never silently renews authority on its own.
      </p>
    </div>
  );
}

function stageHint(
  key: (typeof STAGES)[number]["key"],
  state: StageState,
  versionCount: number,
  decisionCount: number,
  usageCount: number,
): string {
  switch (key) {
    case "grant":
      return "Recorded with a grantor";
    case "interpret":
      return state === "done" ? `${versionCount} version row${versionCount === 1 ? "" : "s"}` : "Missing version lineage";
    case "evaluate":
      return decisionCount > 0 ? `${decisionCount} decision${decisionCount === 1 ? "" : "s"} recorded` : "No evaluation yet";
    case "monitor":
      return usageCount > 0 ? `${usageCount} telemetry event${usageCount === 1 ? "" : "s"}` : "No telemetry yet";
    case "reassess":
      return versionCount > 1 ? `${versionCount - 1} amendment${versionCount - 1 === 1 ? "" : "s"}` : state === "active" ? "Review suggested" : "No amendment yet";
    case "revalidate":
      return state === "done" ? "Last decision aligned" : state === "failed" ? "Last decision denied" : "Awaiting evidence";
    case "restrict":
      return state === "failed" ? "Revoked" : state === "done" ? "Expired" : state === "active" ? "Expiry approaching" : "Within term";
  }
}

function Metric({ label, value, tone }: { label: string; value: number; tone: Tone }) {
  const color =
    tone === "success"
      ? "text-emerald-200"
      : tone === "warning"
        ? "text-amber-200"
        : tone === "danger"
          ? "text-rose-200"
          : "text-slate-100";
  return (
    <Panel className="p-4">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={cx("mt-1 text-2xl font-semibold tabular-nums", color)}>{value}</p>
    </Panel>
  );
}
