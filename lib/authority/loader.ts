import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthorityPolicy, AuthorityUsage } from "./types";

export interface LoadedAgent {
  id: string;
  externalId: string;
  displayName: string;
  status: "active" | "paused" | "revoked";
}

export interface LoadedAuthority {
  agent: LoadedAgent;
  policy: AuthorityPolicy | null;
  ancestors: AuthorityPolicy[];
  usage: AuthorityUsage;
  ancestorUsage: Record<string, AuthorityUsage>;
  policyRowId: string | null;
  policyVersion: number;
  /** Explains why a chain could not be resolved, for the UI. */
  chainNote?: string;
}

type AgentRow = {
  id: string;
  external_id: string;
  display_name: string;
  status: "active" | "paused" | "revoked";
};

type PolicyRow = {
  id: string;
  name: string;
  agent_id: string;
  allowed_actions: string[];
  allowed_resources: string[];
  max_amount: number | null;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  expires_at: string;
  revoked_at: string | null;
  current_version: number;
  created_at: string;
};

type DelegationRow = {
  id: string;
  parent_agent_id: string;
  child_agent_id: string;
  parent_policy_id: string | null;
  delegated_actions: string[];
  allowed_resources: string[];
  max_amount: number | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

const POLICY_COLUMNS =
  "id, name, agent_id, allowed_actions, allowed_resources, max_amount, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, expires_at, revoked_at, current_version, created_at";

function optionalNumber(value: number | null): number | undefined {
  return value === null || value === undefined ? undefined : Number(value);
}

function minimumDefined(values: Array<number | null | undefined>): number | undefined {
  const defined = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return defined.length > 0 ? Math.min(...defined) : undefined;
}

function earliest(values: Array<string | null | undefined>): string | undefined {
  const times = values
    .filter((value): value is string => typeof value === "string" && value.trim() !== "")
    .map((value) => ({ value, time: Date.parse(value) }))
    .filter((entry) => Number.isFinite(entry.time));
  if (times.length === 0) return undefined;
  times.sort((a, b) => a.time - b.time);
  return times[0].value;
}

export function mapPolicyRow(row: PolicyRow, agentExternalId: string): AuthorityPolicy {
  return {
    id: row.id,
    name: row.name,
    principal: "Workspace member",
    agentId: agentExternalId,
    allowedActions: row.allowed_actions ?? [],
    allowedResources: row.allowed_resources ?? [],
    maxAmount: optionalNumber(row.max_amount),
    budgetAmount: optionalNumber(row.budget_amount),
    maxTokens: optionalNumber(row.max_tokens),
    maxComputeSeconds: optionalNumber(row.max_compute_seconds),
    maxToolCalls: optionalNumber(row.max_tool_calls),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    version: row.current_version,
  };
}

async function loadAgent(supabase: SupabaseClient, workspaceId: string, agentId: string): Promise<LoadedAgent | null> {
  const { data } = await supabase
    .from("agents")
    .select("id, external_id, display_name, status")
    .eq("workspace_id", workspaceId)
    .eq("id", agentId)
    .maybeSingle();
  if (!data) return null;
  const row = data as AgentRow;
  return { id: row.id, externalId: row.external_id, displayName: row.display_name, status: row.status };
}

async function activePolicyForAgent(
  supabase: SupabaseClient,
  workspaceId: string,
  agentId: string,
): Promise<PolicyRow | null> {
  const { data } = await supabase
    .from("authority_policies")
    .select(POLICY_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("agent_id", agentId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as PolicyRow | null) ?? null;
}

/** Aggregates allowed consumption for one or more agents since a point in time. */
export async function loadUsageForAgents(
  supabase: SupabaseClient,
  workspaceId: string,
  agentIds: string[],
  since: string,
): Promise<AuthorityUsage> {
  if (agentIds.length === 0) return { amount: 0, tokens: 0, computeSeconds: 0, toolCalls: 0 };

  const { data } = await supabase
    .from("usage_events")
    .select("event_type, input_tokens, output_tokens, compute_seconds, amount")
    .eq("workspace_id", workspaceId)
    .in("agent_id", agentIds)
    .eq("status", "allowed")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);

  const rows = (data as {
    event_type: string;
    input_tokens: number | null;
    output_tokens: number | null;
    compute_seconds: number | null;
    amount: number | null;
  }[] | null) ?? [];

  let tokens = 0;
  let computeSeconds = 0;
  let amount = 0;
  let toolCalls = 0;
  for (const row of rows) {
    tokens += Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
    computeSeconds += Number(row.compute_seconds ?? 0);
    amount += Number(row.amount ?? 0);
    if (row.event_type === "tool_call") toolCalls += 1;
  }
  return { tokens, computeSeconds, amount, toolCalls };
}

/**
 * Loads the effective authority for an agent from trusted storage.
 *
 * When a live delegation exists, the leaf is the delegated scope (narrowed by
 * any direct policy on the child) and the parent policy is the ancestor. The
 * parent's cumulative budget is evaluated against the whole delegated subtree,
 * so a sibling cannot silently exhaust the parent's authority.
 */
export async function loadAuthority(
  supabase: SupabaseClient,
  workspaceId: string,
  agentId: string,
): Promise<LoadedAuthority | null> {
  const agent = await loadAgent(supabase, workspaceId, agentId);
  if (!agent) return null;

  const directPolicy = await activePolicyForAgent(supabase, workspaceId, agentId);

  const { data: delegationData } = await supabase
    .from("agent_delegations")
    .select(
      "id, parent_agent_id, child_agent_id, parent_policy_id, delegated_actions, allowed_resources, max_amount, expires_at, revoked_at, created_at",
    )
    .eq("workspace_id", workspaceId)
    .eq("child_agent_id", agentId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const delegation = (delegationData as DelegationRow | null) ?? null;
  const emptyUsage: AuthorityUsage = { amount: 0, tokens: 0, computeSeconds: 0, toolCalls: 0 };

  if (delegation) {
    const parent = await loadAgent(supabase, workspaceId, delegation.parent_agent_id);
    let parentPolicy: PolicyRow | null = null;
    if (delegation.parent_policy_id) {
      const { data } = await supabase
        .from("authority_policies")
        .select(POLICY_COLUMNS)
        .eq("workspace_id", workspaceId)
        .eq("id", delegation.parent_policy_id)
        .maybeSingle();
      parentPolicy = (data as PolicyRow | null) ?? null;
    }
    if (!parentPolicy) {
      parentPolicy = await activePolicyForAgent(supabase, workspaceId, delegation.parent_agent_id);
    }

    if (!parent) {
      return {
        agent,
        policy: null,
        ancestors: [],
        usage: emptyUsage,
        ancestorUsage: {},
        policyRowId: directPolicy?.id ?? null,
        policyVersion: directPolicy?.current_version ?? 0,
        chainNote: "The delegating agent no longer exists.",
      };
    }

    const parentAuthority = parentPolicy ? mapPolicyRow(parentPolicy, parent.externalId) : null;
    const delegatedActions = delegation.delegated_actions ?? [];
    const delegatedResources = delegation.allowed_resources ?? [];
    const directActions = directPolicy?.allowed_actions ?? delegatedActions;
    const directResources = directPolicy?.allowed_resources ?? delegatedResources;

    const leaf: AuthorityPolicy = {
      id: directPolicy?.id ?? `delegation:${delegation.id}`,
      name: directPolicy?.name ?? `${parent.displayName} → ${agent.displayName}`,
      principal: "Delegated authority",
      agentId: agent.externalId,
      allowedActions: delegatedActions.filter((action) => directActions.includes(action)),
      allowedResources: delegatedResources.filter((resource) => directResources.includes(resource)),
      maxAmount: minimumDefined([directPolicy?.max_amount, delegation.max_amount]),
      budgetAmount: minimumDefined([directPolicy?.budget_amount]),
      maxTokens: minimumDefined([directPolicy?.max_tokens]),
      maxComputeSeconds: minimumDefined([directPolicy?.max_compute_seconds]),
      maxToolCalls: minimumDefined([directPolicy?.max_tool_calls]),
      expiresAt:
        earliest([delegation.expires_at, directPolicy?.expires_at, parentPolicy?.expires_at]) ??
        parentPolicy?.expires_at ??
        delegation.created_at,
      revokedAt: directPolicy?.revoked_at ?? delegation.revoked_at,
      version: directPolicy?.current_version ?? 1,
      delegatedFrom: parentAuthority?.id ?? "missing-parent-policy",
      delegatedActions,
    };

    const usage = await loadUsageForAgents(supabase, workspaceId, [agentId], delegation.created_at);

    // Parent budgets cover the parent itself and every delegated child.
    let ancestorUsage: Record<string, AuthorityUsage> = {};
    if (parentAuthority && parentPolicy) {
      const { data: siblingRows } = await supabase
        .from("agent_delegations")
        .select("child_agent_id")
        .eq("workspace_id", workspaceId)
        .eq("parent_agent_id", delegation.parent_agent_id)
        .is("revoked_at", null);
      const childIds = ((siblingRows as { child_agent_id: string }[] | null) ?? []).map((row) => row.child_agent_id);
      const lineageUsage = await loadUsageForAgents(
        supabase,
        workspaceId,
        [delegation.parent_agent_id, ...childIds],
        parentPolicy.created_at,
      );
      ancestorUsage = { [parentAuthority.id]: lineageUsage };
    }

    return {
      agent,
      policy: leaf,
      ancestors: parentAuthority ? [parentAuthority] : [],
      usage,
      ancestorUsage,
      policyRowId: directPolicy?.id ?? null,
      policyVersion: leaf.version,
      chainNote: parentAuthority
        ? undefined
        : "The parent agent has no live authority policy, so delegated actions cannot be verified.",
    };
  }

  if (!directPolicy) {
    return {
      agent,
      policy: null,
      ancestors: [],
      usage: emptyUsage,
      ancestorUsage: {},
      policyRowId: null,
      policyVersion: 0,
      chainNote: "This agent has no live authority policy.",
    };
  }

  const policy = mapPolicyRow(directPolicy, agent.externalId);
  const usage = await loadUsageForAgents(supabase, workspaceId, [agentId], directPolicy.created_at);

  return {
    agent,
    policy,
    ancestors: [],
    usage,
    ancestorUsage: {},
    policyRowId: directPolicy.id,
    policyVersion: directPolicy.current_version,
  };
}
