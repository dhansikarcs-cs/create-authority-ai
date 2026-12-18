import type { Metadata } from "next";
import Link from "next/link";
import { Bot, GitBranch, Plus, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { authorityLabel, loadFleet } from "@/lib/app/fleet";
import { formatCompact, formatCurrency } from "@/lib/app/format";
import { agentContinuity, classifyAgentActivity } from "@/lib/app/monitoring";
import { loadLastSeenByAgent } from "@/lib/app/monitoring-data";
import { LiveRefresh } from "@/components/live-refresh";
import {
  Badge,
  DemoBadge,
  EmptyState,
  PageHeader,
  Panel,
  ProgressBar,
  StatusBadge,
  cx,
  tdClass,
  thClass,
  type Tone,
} from "@/components/ui";

export const metadata: Metadata = { title: "Agent fleet · Remit" };

const AUTHORITY_TONE: Record<string, Tone> = {
  valid: "success",
  delegated: "info",
  expired: "danger",
  none: "warning",
  unresolved: "danger",
};

function usagePressure(used: number, limit: number | null): number {
  if (limit === null || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; authority?: string }>;
}) {
  const params = await searchParams;
  const context = await requireWorkspace();
  const supabase = await createClient();
  const [fleet, lastSeen, denialRows] = await Promise.all([
    loadFleet(supabase, context.workspace.id),
    loadLastSeenByAgent(supabase, context.workspace.id),
    supabase
      .from("authority_decisions")
      .select("agent_id")
      .eq("workspace_id", context.workspace.id)
      .eq("allowed", false)
      .gte("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()),
  ]);

  const recentDenialsByAgent = new Map<string, number>();
  for (const row of (denialRows.data as { agent_id: string | null }[] | null) ?? []) {
    if (row.agent_id) recentDenialsByAgent.set(row.agent_id, (recentDenialsByAgent.get(row.agent_id) ?? 0) + 1);
  }

  const query = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "all";
  const authority = params.authority ?? "all";

  const filtered = fleet.filter((agent) => {
    if (query && !`${agent.displayName} ${agent.externalId}`.toLowerCase().includes(query)) return false;
    if (status !== "all" && agent.status !== status) return false;
    if (authority !== "all" && agent.authorityState !== authority) return false;
    return true;
  });

  const counts = {
    total: fleet.length,
    active: fleet.filter((agent) => agent.status === "active").length,
    attention: fleet.filter((agent) => agent.openAlerts > 0 || agent.authorityState === "expired" || agent.authorityState === "none").length,
    delegated: fleet.filter((agent) => agent.parent !== null).length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent intelligence"
        title="Agent fleet"
        description="Every registered agent with its identity, current authority, resource consumption and open signals in one place."
        actions={
          <>
            <LiveRefresh />
            <Link href="/agents/new" className="btn btn-primary">
              <Plus className="h-3.5 w-3.5" />
              Register agent
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCell label="Registered agents" value={counts.total} icon={Bot} />
        <SummaryCell label="Active" value={counts.active} icon={ShieldCheck} tone="success" />
        <SummaryCell label="Needs attention" value={counts.attention} icon={ShieldAlert} tone={counts.attention > 0 ? "warning" : "neutral"} />
        <SummaryCell label="Delegated agents" value={counts.delegated} icon={GitBranch} tone="info" />
      </div>

      <Panel className="overflow-hidden">
        <form method="get" className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
            <input
              type="search"
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Search by name or external id"
              className="input pl-9"
              aria-label="Search agents"
            />
          </div>
          <select name="status" defaultValue={status} className="input sm:w-40" aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="revoked">Revoked</option>
          </select>
          <select name="authority" defaultValue={authority} className="input sm:w-48" aria-label="Filter by authority">
            <option value="all">All authority states</option>
            <option value="valid">Within authority</option>
            <option value="delegated">Delegated</option>
            <option value="expired">Expired</option>
            <option value="none">No authority</option>
          </select>
          <button type="submit" className="btn btn-secondary">
            Apply
          </button>
        </form>

        {filtered.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Bot}
              title={fleet.length === 0 ? "No agents registered yet" : "No agents match these filters"}
              description={
                fleet.length === 0
                  ? "Register an agent, then grant it human authority and resource budgets before it can act."
                  : "Clear the search or filters to see the full fleet."
              }
              action={
                fleet.length === 0 ? (
                  <Link href="/agents/new" className="btn btn-primary">
                    Register your first agent
                  </Link>
                ) : (
                  <Link href="/agents" className="btn btn-secondary">
                    Reset filters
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
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Authority</th>
                  <th className={thClass}>Combined monitoring</th>
                  <th className={thClass}>Last seen</th>
                  <th className={thClass}>30-day usage</th>
                  <th className={thClass}>Budget pressure</th>
                  <th className={thClass}>Alerts</th>
                  <th className={thClass}>Relationships</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((agent) => {
                  const spendPressure = usagePressure(agent.usage.amount ?? 0, agent.policy?.budgetAmount ?? null);
                  const tokenPressure = usagePressure(agent.usage.tokens ?? 0, agent.policy?.maxTokens ?? null);
                  const pressure = Math.max(spendPressure, tokenPressure);
                  const lastSeenAt = lastSeen.get(agent.id) ?? null;
                  const activity = classifyAgentActivity(lastSeenAt);
                  const continuity = agentContinuity({
                    status: agent.status,
                    authorityState: agent.authorityState,
                    openAlerts: agent.openAlerts,
                    criticalAlerts: agent.criticalAlerts,
                    budgetPressurePct: pressure,
                    recentDenied: recentDenialsByAgent.get(agent.id) ?? 0,
                    lastSeenAt,
                  });
                  return (
                    <tr key={agent.id} className="group cursor-pointer">
                      <td className={tdClass}>
                        <Link href={`/agents/${agent.id}`} className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                            <Bot className="h-4 w-4 text-slate-400" />
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-medium text-slate-100 group-hover:text-white">
                                {agent.displayName}
                              </span>
                              {agent.isDemo ? <DemoBadge /> : null}
                            </span>
                            <span className="block truncate font-mono text-[10.5px] text-slate-600">{agent.externalId}</span>
                          </span>
                        </Link>
                      </td>
                      <td className={tdClass}>
                        <StatusBadge status={agent.status} />
                      </td>
                      <td className={tdClass}>
                        <div className="flex items-center gap-2">
                          <Badge tone={AUTHORITY_TONE[agent.authorityState] ?? "neutral"}>
                            {authorityLabel(agent.authorityState)}
                          </Badge>
                        </div>
                        {agent.policy ? (
                          <p className="mt-1 text-[10px] text-slate-600">
                            v{agent.policy.currentVersion} · {agent.policy.allowedActions.length} actions ·{" "}
                            {agent.policy.allowedResources.length} resources
                          </p>
                        ) : null}
                      </td>
                      <td className={tdClass}>
                        <Badge tone={continuity.tone}>{continuity.label}</Badge>
                        <p className="mt-1 max-w-[180px] text-[10px] leading-4 text-slate-600">{continuity.detail}</p>
                      </td>
                      <td className={tdClass}>
                        <Badge tone={activity.tone}>{activity.label}</Badge>
                        <p className="mt-1 text-[10px] leading-4 text-slate-600">{activity.detail}</p>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[12px] text-slate-300">{formatCompact(agent.usage.tokens ?? 0)} tokens</p>
                        <p className="text-[11px] text-slate-600">{formatCurrency(agent.usage.amount ?? 0)} spend</p>
                      </td>
                      <td className={tdClass}>
                        {pressure > 0 ? (
                          <div className="w-32">
                            <ProgressBar
                              value={pressure}
                              tone={pressure >= 100 ? "danger" : pressure >= 85 ? "warning" : "success"}
                            />
                            <p className="mt-1 text-[10px] text-slate-600">{pressure}% of budget</p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-600">No budget</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        {agent.openAlerts === 0 ? (
                          <span className="text-[11px] text-slate-600">None</span>
                        ) : (
                          <Link
                            href={`/alerts?agent=${agent.id}`}
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px]",
                              agent.criticalAlerts > 0
                                ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-200"
                                : "border-amber-400/25 bg-amber-400/[0.08] text-amber-200",
                            )}
                          >
                            <ShieldAlert className="h-3 w-3" />
                            {agent.openAlerts}
                          </Link>
                        )}
                      </td>
                      <td className={tdClass}>
                        <div className="space-y-0.5 text-[11px]">
                          {agent.parent ? (
                            <Link href={`/agents/${agent.parent.id}`} className="block text-slate-400 hover:text-cyan-200">
                              ↑ {agent.parent.displayName}
                            </Link>
                          ) : (
                            <span className="block text-slate-600">Root agent</span>
                          )}
                          <span className="block text-slate-600">
                            {agent.childCount} delegated child{agent.childCount === 1 ? "" : "ren"}
                          </span>
                        </div>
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
        Usage is observed telemetry recorded through the Remit gateway, aggregated over the last 30 days. Agents with no
        telemetry show zero usage — absence of data is not evidence of inactivity.{" "}
        <Link href="/integrations" className="text-cyan-200 hover:text-cyan-100">
          Connect a source
        </Link>
        .
      </p>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: number;
  icon: typeof Bot;
  tone?: Tone;
}) {
  const color =
    tone === "success"
      ? "text-emerald-200"
      : tone === "warning"
        ? "text-amber-200"
        : tone === "info"
          ? "text-sky-200"
          : "text-slate-200";
  return (
    <Panel className="flex items-center justify-between p-4">
      <div>
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className={cx("mt-1 text-2xl font-semibold tabular-nums", color)}>{value}</p>
      </div>
      <Icon className="h-4 w-4 text-slate-600" />
    </Panel>
  );
}
