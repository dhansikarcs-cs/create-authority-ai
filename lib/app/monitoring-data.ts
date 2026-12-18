import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyAgentActivity,
  combineSignals,
  type CombinedStatus,
  type MonitorSignal,
} from "./monitoring";
import type { Tone } from "@/components/ui";

/** Latest real telemetry timestamp per agent. Demo rows are deliberately excluded. */
export type LastSeenMap = Map<string, string | null>;

export async function loadLastSeenByAgent(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<LastSeenMap> {
  const [eventsRes, keysRes] = await Promise.all([
    supabase
      .from("usage_events")
      .select("agent_id, created_at")
      .eq("workspace_id", workspaceId)
      .eq("is_demo", false)
      .order("created_at", { ascending: false })
      .limit(10000),
    supabase
      .from("api_keys")
      .select("agent_id, last_used_at")
      .eq("workspace_id", workspaceId)
      .not("last_used_at", "is", null),
  ]);

  const latest = new Map<string, string>();
  for (const row of (eventsRes.data as { agent_id: string | null; created_at: string }[] | null) ?? []) {
    if (row.agent_id && row.created_at && !latest.has(row.agent_id)) latest.set(row.agent_id, row.created_at);
  }
  for (const row of (keysRes.data as { agent_id: string | null; last_used_at: string | null }[] | null) ?? []) {
    if (!row.agent_id || !row.last_used_at) continue;
    const current = latest.get(row.agent_id);
    if (!current || Date.parse(row.last_used_at) > Date.parse(current)) {
      latest.set(row.agent_id, row.last_used_at);
    }
  }
  return latest;
}

export function newestSeen(lastSeen: LastSeenMap): string | null {
  let newest: string | null = null;
  for (const value of lastSeen.values()) {
    if (!value) continue;
    if (!newest || Date.parse(value) > Date.parse(newest)) newest = value;
  }
  return newest;
}

export function workspaceSignals(args: {
  agents: { id: string; status: string }[];
  activePolicyAgentIds: Set<string>;
  activePolicyCount: number;
  decisionCount: number;
  telemetryCount: number;
  openAlertCount: number;
  criticalAlertCount: number;
  budgetPressurePct: number;
  lastSeen: LastSeenMap;
}): { signals: MonitorSignal[]; combined: CombinedStatus } {
  const activeAgents = args.agents.filter((agent) => agent.status === "active");
  const covered = activeAgents.filter((agent) => args.activePolicyAgentIds.has(agent.id)).length;
  const activity = classifyAgentActivity(newestSeen(args.lastSeen));
  const hasEvents = args.decisionCount > 0 || args.telemetryCount > 0;

  const signals: MonitorSignal[] = [
    {
      label: "Authority grants",
      ok: activeAgents.every((agent) => args.activePolicyAgentIds.has(agent.id)),
      tone: covered < activeAgents.length ? "warning" : "success",
      detail: `${args.activePolicyCount} live polic${args.activePolicyCount === 1 ? "y" : "ies"} covering ${covered}/${activeAgents.length} active agents`,
      href: "/authority",
    },
    {
      label: "Policy & ethics boundaries",
      ok: args.activePolicyCount > 0 || activeAgents.length === 0,
      tone: args.activePolicyCount > 0 ? "success" : "warning",
      detail: args.activePolicyCount > 0 ? "Scoped actions/resources/limits enforced per action" : "No policy boundaries configured",
      href: "/policies",
    },
    {
      label: "Budget / resource limits",
      ok: args.criticalAlertCount === 0 && args.budgetPressurePct < 100,
      tone:
        args.criticalAlertCount > 0 || args.budgetPressurePct >= 100
          ? "danger"
          : args.budgetPressurePct >= 85 || args.openAlertCount > 0
            ? "warning"
            : "success",
      detail:
        args.criticalAlertCount > 0
          ? "Critical budget/authority alerts open"
          : args.budgetPressurePct > 0
            ? `Workspace usage at ${args.budgetPressurePct}% of configured limits (30d)`
            : "No budget pressure recorded",
      href: "/budgets",
    },
    {
      label: "Live monitoring feed",
      ok: activeAgents.length === 0 || activity.state === "live",
      tone: (activity.state === "live" ? "success" : "warning") as Tone,
      detail:
        activeAgents.length === 0
          ? "No active agents to monitor"
          : activity.state === "live"
            ? `${activity.detail} ${args.decisionCount} decisions, ${args.telemetryCount} usage events recorded`
            : hasEvents
              ? `${activity.detail} Historical events are preserved in the audit centre`
              : activity.detail,
      href: "/activity",
    },
    {
      label: "Alerts & audit",
      ok: args.openAlertCount === 0,
      tone: args.criticalAlertCount > 0 ? "danger" : args.openAlertCount > 0 ? "warning" : "success",
      detail:
        args.openAlertCount > 0
          ? `${args.openAlertCount} open alert${args.openAlertCount === 1 ? "" : "s"} (${args.criticalAlertCount} critical)`
          : "No open alerts; decisions preserved in audit",
      href: "/alerts",
    },
  ];

  return { signals, combined: combineSignals(signals) };
}
