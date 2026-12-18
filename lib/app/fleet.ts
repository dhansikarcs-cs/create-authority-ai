import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthorityUsage } from "@/lib/authority/types";

export interface FleetPolicy {
  id: string;
  name: string;
  allowedActions: string[];
  allowedResources: string[];
  maxAmount: number | null;
  budgetAmount: number | null;
  maxTokens: number | null;
  maxComputeSeconds: number | null;
  maxToolCalls: number | null;
  expiresAt: string;
  revokedAt: string | null;
  currentVersion: number;
  isDemo: boolean;
}

export interface FleetAgent {
  id: string;
  externalId: string;
  displayName: string;
  description: string | null;
  status: "active" | "paused" | "revoked";
  isDemo: boolean;
  createdAt: string;
  policy: FleetPolicy | null;
  usage: AuthorityUsage;
  openAlerts: number;
  criticalAlerts: number;
  parent: { id: string; displayName: string } | null;
  childCount: number;
  /** Authority state derived from stored facts, never invented. */
  authorityState: "valid" | "expired" | "none" | "delegated" | "unresolved";
}

interface UsageRow {
  agent_id: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  compute_seconds: number | null;
  cpu_seconds: number | null;
  gpu_seconds: number | null;
  amount: number | null;
  event_type: string;
}

const DAY = 24 * 60 * 60 * 1000;

export function emptyUsage(): AuthorityUsage {
  return { amount: 0, tokens: 0, computeSeconds: 0, toolCalls: 0 };
}

/** Aggregates allowed resource consumption per agent over the trailing window. */
export async function loadUsageByAgent(
  supabase: SupabaseClient,
  workspaceId: string,
  since: Date,
): Promise<Map<string, AuthorityUsage>> {
  const { data } = await supabase
    .from("usage_events")
    .select("agent_id, input_tokens, output_tokens, compute_seconds, cpu_seconds, gpu_seconds, amount, event_type")
    .eq("workspace_id", workspaceId)
    .eq("status", "allowed")
    .gte("created_at", since.toISOString())
    .limit(20000);

  const byAgent = new Map<string, AuthorityUsage>();
  for (const row of (data as UsageRow[] | null) ?? []) {
    if (!row.agent_id) continue;
    const usage = byAgent.get(row.agent_id) ?? emptyUsage();
    usage.tokens = (usage.tokens ?? 0) + Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
    usage.computeSeconds =
      (usage.computeSeconds ?? 0) + Number(row.compute_seconds ?? 0) + Number(row.cpu_seconds ?? 0) + Number(row.gpu_seconds ?? 0);
    usage.amount = (usage.amount ?? 0) + Number(row.amount ?? 0);
    if (row.event_type === "tool_call") usage.toolCalls = (usage.toolCalls ?? 0) + 1;
    byAgent.set(row.agent_id, usage);
  }
  return byAgent;
}

type AgentRow = {
  id: string;
  external_id: string;
  display_name: string;
  description: string | null;
  status: "active" | "paused" | "revoked";
  is_demo: boolean;
  created_at: string;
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
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  expires_at: string;
  revoked_at: string | null;
  current_version: number;
  is_demo: boolean;
};

type DelegationRow = {
  id: string;
  parent_agent_id: string;
  child_agent_id: string;
  expires_at: string | null;
  revoked_at: string | null;
};

type AlertRow = { agent_id: string | null; severity: string };

function toPolicy(row: PolicyRow): FleetPolicy {
  return {
    id: row.id,
    name: row.name,
    allowedActions: row.allowed_actions ?? [],
    allowedResources: row.allowed_resources ?? [],
    maxAmount: row.max_amount === null ? null : Number(row.max_amount),
    budgetAmount: row.budget_amount === null ? null : Number(row.budget_amount),
    maxTokens: row.max_tokens === null ? null : Number(row.max_tokens),
    maxComputeSeconds: row.max_compute_seconds === null ? null : Number(row.max_compute_seconds),
    maxToolCalls: row.max_tool_calls === null ? null : Number(row.max_tool_calls),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    currentVersion: row.current_version,
    isDemo: row.is_demo,
  };
}

export async function loadFleet(
  supabase: SupabaseClient,
  workspaceId: string,
  options: { usageDays?: number } = {},
): Promise<FleetAgent[]> {
  const usageDays = options.usageDays ?? 30;
  const since = new Date(Date.now() - usageDays * DAY);

  const [agentsRes, policiesRes, delegationsRes, alertsRes, usage] = await Promise.all([
    supabase
      .from("agents")
      .select("id, external_id, display_name, description, status, is_demo, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase
      .from("authority_policies")
      .select(
        "id, agent_id, name, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, is_demo",
      )
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null),
    supabase
      .from("agent_delegations")
      .select("id, parent_agent_id, child_agent_id, expires_at, revoked_at")
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null),
    supabase.from("alerts").select("agent_id, severity").eq("workspace_id", workspaceId).eq("status", "open"),
    loadUsageByAgent(supabase, workspaceId, since),
  ]);

  const agents = (agentsRes.data as AgentRow[] | null) ?? [];
  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];
  const delegations = (delegationsRes.data as DelegationRow[] | null) ?? [];
  const alerts = (alertsRes.data as AlertRow[] | null) ?? [];

  const policyByAgent = new Map<string, FleetPolicy>();
  for (const row of policies) policyByAgent.set(row.agent_id, toPolicy(row));

  const alertsByAgent = new Map<string, { open: number; critical: number }>();
  for (const alert of alerts) {
    if (!alert.agent_id) continue;
    const counts = alertsByAgent.get(alert.agent_id) ?? { open: 0, critical: 0 };
    counts.open += 1;
    if (alert.severity === "critical" || alert.severity === "high") counts.critical += 1;
    alertsByAgent.set(alert.agent_id, counts);
  }

  const nameById = new Map(agents.map((agent) => [agent.id, agent.display_name]));
  const parentByChild = new Map<string, { id: string; displayName: string }>();
  const childCounts = new Map<string, number>();
  for (const delegation of delegations) {
    parentByChild.set(delegation.child_agent_id, {
      id: delegation.parent_agent_id,
      displayName: nameById.get(delegation.parent_agent_id) ?? "Unknown agent",
    });
    childCounts.set(delegation.parent_agent_id, (childCounts.get(delegation.parent_agent_id) ?? 0) + 1);
  }

  return agents.map((agent) => {
    const policy = policyByAgent.get(agent.id) ?? null;
    const counts = alertsByAgent.get(agent.id) ?? { open: 0, critical: 0 };
    const parent = parentByChild.get(agent.id) ?? null;

    let authorityState: FleetAgent["authorityState"] = "none";
    if (policy) {
      const expiry = Date.parse(policy.expiresAt);
      authorityState = Number.isFinite(expiry) && expiry <= Date.now() ? "expired" : "valid";
    } else if (parent) {
      authorityState = "delegated";
    }

    return {
      id: agent.id,
      externalId: agent.external_id,
      displayName: agent.display_name,
      description: agent.description,
      status: agent.status,
      isDemo: agent.is_demo,
      createdAt: agent.created_at,
      policy,
      usage: usage.get(agent.id) ?? emptyUsage(),
      openAlerts: counts.open,
      criticalAlerts: counts.critical,
      parent,
      childCount: childCounts.get(agent.id) ?? 0,
      authorityState,
    };
  });
}

export function authorityLabel(state: FleetAgent["authorityState"]): string {
  switch (state) {
    case "valid":
      return "Within authority";
    case "expired":
      return "Authority expired";
    case "delegated":
      return "Delegated";
    case "unresolved":
      return "Unresolved";
    default:
      return "No authority";
  }
}
