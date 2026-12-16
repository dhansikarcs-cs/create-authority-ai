import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Demo workspace seeding.
 *
 * Every row written here is tagged `is_demo = true` and every telemetry row uses
 * `source = 'simulated'`. Nothing in this module is presented as observed
 * production data, and clearing removes exactly what was seeded.
 *
 * Seeding requires migration 0002 (usage_events / alerts / budget columns). If it
 * has not been applied we return a clear instruction instead of writing a
 * half-populated workspace.
 */

const DAY = 24 * 60 * 60 * 1000;

export interface DemoActionResult {
  error?: string;
  message?: string;
}

type EventType = "token_usage" | "compute_usage" | "financial" | "tool_call" | "data_access";

interface DemoAgent {
  externalId: string;
  displayName: string;
  description: string;
  status: "active" | "paused" | "revoked";
}

const DEMO_AGENTS: DemoAgent[] = [
  {
    externalId: "demo-invoice-ops",
    displayName: "Invoice operations agent",
    description: "Reads incoming invoices, checks vendor records and prepares payment proposals for humans.",
    status: "active",
  },
  {
    externalId: "demo-payment-approval",
    displayName: "Payment approval agent",
    description: "A delegated subagent that may prepare payments inside the invoice authority ceiling.",
    status: "active",
  },
  {
    externalId: "demo-vendor-research",
    displayName: "Vendor research agent",
    description: "Researches vendors against the registry. Cannot change vendor records or move money.",
    status: "active",
  },
];

interface DemoPolicy {
  agentIndex: number;
  name: string;
  principal: string;
  actions: string[];
  resources: string[];
  maxAmount: number | null;
  budgetAmount: number | null;
  maxTokens: number | null;
  maxComputeSeconds: number | null;
  maxToolCalls: number | null;
  expiresInDays: number;
  version: number;
  createdDaysAgo: number;
}

const DEMO_POLICIES: DemoPolicy[] = [
  {
    agentIndex: 0,
    name: "Invoice operations authority",
    principal: "Demo finance lead",
    actions: ["read_invoice", "prepare_payment", "lookup_vendor"],
    resources: ["invoices", "payments", "vendor_registry"],
    maxAmount: 5000,
    budgetAmount: 20000,
    maxTokens: 2_000_000,
    maxComputeSeconds: 36_000,
    maxToolCalls: 5_000,
    expiresInDays: 60,
    version: 2,
    createdDaysAgo: 30,
  },
  {
    agentIndex: 1,
    name: "Payment approval authority",
    principal: "Delegated from invoice operations",
    actions: ["prepare_payment"],
    resources: ["payments"],
    maxAmount: 2500,
    budgetAmount: 8000,
    maxTokens: 500_000,
    maxComputeSeconds: 9_000,
    maxToolCalls: 1_200,
    expiresInDays: 30,
    version: 1,
    createdDaysAgo: 18,
  },
  {
    agentIndex: 2,
    name: "Vendor research authority",
    principal: "Demo procurement lead",
    actions: ["read_invoice", "lookup_vendor"],
    resources: ["invoices", "vendor_registry"],
    maxAmount: null,
    budgetAmount: 3000,
    maxTokens: 800_000,
    maxComputeSeconds: 12_000,
    maxToolCalls: 2_000,
    expiresInDays: 45,
    version: 1,
    createdDaysAgo: 24,
  },
];

interface DemoEvent {
  agentIndex: number;
  type: EventType;
  action: string;
  resource: string;
  daysAgo: number;
  hour: number;
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  computeSeconds?: number;
  amount?: number;
  toolName?: string;
  apiEndpoint?: string;
  dataResource?: string;
  dataOperation?: string;
  status?: "allowed" | "blocked";
  code?: string;
}

const DEMO_EVENTS: DemoEvent[] = [
  {
    agentIndex: 0,
    type: "token_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 14,
    hour: 9,
    provider: "openai",
    model: "gpt-4.1",
    inputTokens: 18400,
    outputTokens: 2100,
  },
  {
    agentIndex: 0,
    type: "data_access",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 14,
    hour: 9,
    dataResource: "invoices/2026/INV-1042.pdf",
    dataOperation: "read",
  },
  {
    agentIndex: 0,
    type: "tool_call",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 13,
    hour: 11,
    toolName: "vendor_registry.lookup",
    apiEndpoint: "https://registry.internal/vendors",
  },
  {
    agentIndex: 0,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 13,
    hour: 12,
    amount: 1250,
    provider: "internal-ledger",
  },
  {
    agentIndex: 1,
    type: "token_usage",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 12,
    hour: 10,
    provider: "openai",
    model: "gpt-4.1-mini",
    inputTokens: 6200,
    outputTokens: 780,
  },
  {
    agentIndex: 1,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 12,
    hour: 10,
    amount: 980,
    provider: "internal-ledger",
  },
  {
    agentIndex: 1,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 11,
    hour: 15,
    amount: 3200,
    provider: "internal-ledger",
    status: "blocked",
    code: "AMOUNT_EXCEEDED",
  },
  {
    agentIndex: 2,
    type: "token_usage",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 10,
    hour: 8,
    provider: "anthropic",
    model: "claude-sonnet-4",
    inputTokens: 22400,
    outputTokens: 3100,
  },
  {
    agentIndex: 2,
    type: "tool_call",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 10,
    hour: 8,
    toolName: "vendor_registry.search",
    apiEndpoint: "https://registry.internal/vendors/search",
  },
  {
    agentIndex: 2,
    type: "tool_call",
    action: "update_vendor",
    resource: "vendor_registry",
    daysAgo: 9,
    hour: 16,
    toolName: "vendor_registry.update",
    apiEndpoint: "https://registry.internal/vendors",
    status: "blocked",
    code: "ACTION_OUT_OF_SCOPE",
  },
  {
    agentIndex: 0,
    type: "compute_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 9,
    hour: 7,
    computeSeconds: 420,
    provider: "internal-batch",
  },
  {
    agentIndex: 0,
    type: "token_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 8,
    hour: 9,
    provider: "openai",
    model: "gpt-4.1",
    inputTokens: 31200,
    outputTokens: 4200,
  },
  {
    agentIndex: 0,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 8,
    hour: 13,
    amount: 4850,
    provider: "internal-ledger",
  },
  {
    agentIndex: 1,
    type: "token_usage",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 7,
    hour: 11,
    provider: "openai",
    model: "gpt-4.1-mini",
    inputTokens: 5100,
    outputTokens: 610,
  },
  {
    agentIndex: 1,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 7,
    hour: 11,
    amount: 640,
    provider: "internal-ledger",
  },
  {
    agentIndex: 2,
    type: "data_access",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 6,
    hour: 14,
    dataResource: "vendor_registry/suppliers",
    dataOperation: "read",
  },
  {
    agentIndex: 2,
    type: "compute_usage",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 5,
    hour: 6,
    computeSeconds: 275,
    provider: "internal-batch",
  },
  {
    agentIndex: 0,
    type: "token_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 4,
    hour: 10,
    provider: "openai",
    model: "gpt-4.1",
    inputTokens: 27600,
    outputTokens: 3300,
  },
  {
    agentIndex: 0,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 3,
    hour: 12,
    amount: 2100,
    provider: "internal-ledger",
  },
  {
    agentIndex: 1,
    type: "compute_usage",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 2,
    hour: 9,
    computeSeconds: 180,
    provider: "internal-batch",
  },
  {
    agentIndex: 1,
    type: "financial",
    action: "prepare_payment",
    resource: "payments",
    daysAgo: 2,
    hour: 9,
    amount: 1750,
    provider: "internal-ledger",
  },
  {
    agentIndex: 2,
    type: "token_usage",
    action: "lookup_vendor",
    resource: "vendor_registry",
    daysAgo: 1,
    hour: 15,
    provider: "anthropic",
    model: "claude-sonnet-4",
    inputTokens: 19800,
    outputTokens: 2400,
  },
  {
    agentIndex: 0,
    type: "compute_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 1,
    hour: 17,
    computeSeconds: 360,
    provider: "internal-batch",
  },
  {
    agentIndex: 0,
    type: "token_usage",
    action: "read_invoice",
    resource: "invoices",
    daysAgo: 0,
    hour: 8,
    provider: "openai",
    model: "gpt-4.1",
    inputTokens: 9300,
    outputTokens: 1200,
  },
];

function isoDaysAgo(days: number, hour = 12): string {
  const date = new Date(Date.now() - days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function isoDaysAhead(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

function isMissingSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    /does not exist|schema cache|column .* does not exist/i.test(message)
  );
}

const MIGRATION_HINT =
  "Demo data needs migration 0002. Run supabase/migrations/0002_resource_intelligence.sql in the Supabase SQL editor, then try again.";

/** Seeds a fully labelled demo workspace. Idempotent: refuses if demo rows exist. */
export async function seedDemoWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string,
): Promise<DemoActionResult> {
  const probe = await admin
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("is_demo", true);

  if (probe.error && isMissingSchema(probe.error)) return { error: MIGRATION_HINT };
  if ((probe.count ?? 0) > 0) {
    return { message: "Demo data is already present. Clear it first if you want a fresh copy." };
  }

  const existing = await admin
    .from("agents")
    .select("external_id")
    .eq("workspace_id", workspaceId)
    .in(
      "external_id",
      DEMO_AGENTS.map((agent) => agent.externalId),
    );
  if (existing.error && isMissingSchema(existing.error)) return { error: MIGRATION_HINT };
  if ((existing.data ?? []).length > 0) {
    return {
      error:
        "One or more demo agent ids already exist in this workspace. Remove them, or clear demo data, before seeding.",
    };
  }

  // ---- Agents ------------------------------------------------------------
  const agentIds: string[] = [];
  for (const agent of DEMO_AGENTS) {
    const created = isoDaysAgo(30);
    const { data, error } = await admin
      .from("agents")
      .insert({
        workspace_id: workspaceId,
        external_id: agent.externalId,
        display_name: agent.displayName,
        description: agent.description,
        status: agent.status,
        is_demo: true,
        created_at: created,
        updated_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error || !data) return { error: `Could not create demo agents: ${error?.message ?? "unknown error"}` };
    agentIds.push((data as { id: string }).id);
  }

  // ---- Policies + immutable version history -------------------------------
  const policyIds: string[] = [];
  for (const policy of DEMO_POLICIES) {
    const agentId = agentIds[policy.agentIndex];
    const createdAt = isoDaysAgo(policy.createdDaysAgo);
    const { data, error } = await admin
      .from("authority_policies")
      .insert({
        workspace_id: workspaceId,
        agent_id: agentId,
        principal_user_id: userId,
        name: policy.name,
        allowed_actions: policy.actions,
        allowed_resources: policy.resources,
        max_amount: policy.maxAmount,
        budget_amount: policy.budgetAmount,
        max_tokens: policy.maxTokens,
        max_compute_seconds: policy.maxComputeSeconds,
        max_tool_calls: policy.maxToolCalls,
        expires_at: isoDaysAhead(policy.expiresInDays),
        current_version: policy.version,
        is_demo: true,
        created_at: createdAt,
        updated_at: createdAt,
      })
      .select("id")
      .single();
    if (error || !data) {
      if (isMissingSchema(error)) return { error: MIGRATION_HINT };
      return { error: `Could not create demo authority: ${error?.message ?? "unknown error"}` };
    }
    const policyId = (data as { id: string }).id;
    policyIds.push(policyId);

    const versions = Array.from({ length: policy.version }, (_, index) => {
      const version = index + 1;
      const isCurrent = version === policy.version;
      return {
        policy_id: policyId,
        workspace_id: workspaceId,
        version,
        allowed_actions: policy.actions,
        allowed_resources: policy.resources,
        max_amount: policy.maxAmount,
        budget_amount: isCurrent ? policy.budgetAmount : Math.floor((policy.budgetAmount ?? 0) * 0.75) || null,
        max_tokens: isCurrent ? policy.maxTokens : Math.floor((policy.maxTokens ?? 0) * 0.75) || null,
        max_compute_seconds: isCurrent ? policy.maxComputeSeconds : Math.floor((policy.maxComputeSeconds ?? 0) * 0.75) || null,
        max_tool_calls: isCurrent ? policy.maxToolCalls : Math.floor((policy.maxToolCalls ?? 0) * 0.75) || null,
        expires_at: isoDaysAhead(policy.expiresInDays),
        change_reason:
          version === 1
            ? "Initial grant recorded for the demo workspace."
            : "Raised the ceiling after a human review of the demo workload.",
        created_by: userId,
        is_demo: true,
        created_at:
          version === 1
            ? createdAt
            : isoDaysAgo(Math.max(1, policy.createdDaysAgo - 6)),
      };
    });

    const versionWrite = await admin.from("authority_policy_versions").insert(versions);
    if (versionWrite.error) {
      if (isMissingSchema(versionWrite.error)) return { error: MIGRATION_HINT };
      return { error: `Could not write demo version history: ${versionWrite.error.message}` };
    }
  }

  // ---- One delegation: invoice ops -> payment approval --------------------
  const delegation = await admin.from("agent_delegations").insert({
    workspace_id: workspaceId,
    parent_agent_id: agentIds[0],
    child_agent_id: agentIds[1],
    parent_policy_id: policyIds[0],
    delegated_actions: ["prepare_payment"],
    allowed_resources: ["payments"],
    max_amount: 2500,
    expires_at: isoDaysAhead(30),
    created_at: isoDaysAgo(18),
  });
  if (delegation.error) {
    return { error: `Could not create the demo delegation: ${delegation.error.message}` };
  }

  // ---- Telemetry + decisions ---------------------------------------------
  for (const event of DEMO_EVENTS) {
    const agentId = agentIds[event.agentIndex];
    const policyId = policyIds[event.agentIndex];
    const createdAt = isoDaysAgo(event.daysAgo, event.hour);
    const blocked = event.status === "blocked";
    const policyVersion = DEMO_POLICIES[event.agentIndex].version;

    const eventWrite = await admin
      .from("usage_events")
      .insert({
        workspace_id: workspaceId,
        agent_id: agentId,
        policy_id: policyId,
        policy_version: policyVersion,
        event_type: event.type,
        source: "simulated",
        provider: event.provider ?? null,
        model: event.model ?? null,
        input_tokens: event.inputTokens ?? null,
        output_tokens: event.outputTokens ?? null,
        compute_seconds: event.computeSeconds ?? null,
        amount: event.amount ?? null,
        tool_name: event.toolName ?? null,
        api_endpoint: event.apiEndpoint ?? null,
        data_resource: event.dataResource ?? null,
        data_operation: event.dataOperation ?? null,
        status: blocked ? "blocked" : "allowed",
        enforcement_code: blocked ? event.code ?? "RESOURCE_BUDGET_EXCEEDED" : null,
        metadata: { demo: true, agent: DEMO_AGENTS[event.agentIndex].externalId },
        is_demo: true,
        created_at: createdAt,
      })
      .select("id")
      .single();

    if (eventWrite.error) {
      if (isMissingSchema(eventWrite.error)) return { error: MIGRATION_HINT };
      return { error: `Could not write demo telemetry: ${eventWrite.error.message}` };
    }

    const decisionWrite = await admin.from("authority_decisions").insert({
      workspace_id: workspaceId,
      agent_id: agentId,
      policy_id: policyId,
      policy_version: policyVersion,
      action: event.action,
      resource: event.resource,
      amount: event.amount ?? null,
      allowed: !blocked,
      decision_code: blocked ? event.code ?? "RESOURCE_BUDGET_EXCEEDED" : "AUTHORIZED",
      reason: blocked
        ? "The demo event was denied by the deterministic engine. See the enforcement code."
        : "The demo event was inside the recorded human-granted authority.",
      request_payload: { demo: true, event_type: event.type, agent: DEMO_AGENTS[event.agentIndex].externalId },
      is_demo: true,
      created_at: createdAt,
    });
    if (decisionWrite.error) {
      if (isMissingSchema(decisionWrite.error)) return { error: MIGRATION_HINT };
      return { error: `Could not write demo decisions: ${decisionWrite.error.message}` };
    }
  }

  // ---- Alerts ------------------------------------------------------------
  const alertWrites = await admin.from("alerts").insert([
    {
      workspace_id: workspaceId,
      agent_id: agentIds[1],
      policy_id: policyIds[1],
      severity: "high",
      category: "resource",
      title: "Payment approval agent approached its delegated ceiling",
      description:
        "Demo telemetry shows the delegated payment authority using most of its cumulative spend budget. A human should review whether the delegation still fits the work.",
      status: "open",
      metadata: { demo: true },
      is_demo: true,
      created_at: isoDaysAgo(2, 9),
    },
    {
      workspace_id: workspaceId,
      agent_id: agentIds[2],
      policy_id: policyIds[2],
      severity: "medium",
      category: "authority",
      title: "Blocked attempt to change a vendor record",
      description:
        "The vendor research agent attempted an action that was never granted. The deterministic engine denied it and the attempt is preserved in the audit trail.",
      status: "open",
      metadata: { demo: true, code: "ACTION_OUT_OF_SCOPE" },
      is_demo: true,
      created_at: isoDaysAgo(9, 16),
    },
    {
      workspace_id: workspaceId,
      agent_id: agentIds[0],
      policy_id: policyIds[0],
      severity: "low",
      category: "evidence",
      title: "Demo authority is due for human revalidation",
      description:
        "The invoice operations authority was amended once. This demo alert illustrates how CREATE surfaces reassessment without ever renewing authority on its own.",
      status: "open",
      metadata: { demo: true },
      is_demo: true,
      created_at: isoDaysAgo(1, 7),
    },
  ]);
  if (alertWrites.error) {
    if (isMissingSchema(alertWrites.error)) return { error: MIGRATION_HINT };
    return { error: `Could not write demo alerts: ${alertWrites.error.message}` };
  }

  return {
    message: `Demo workspace seeded: ${DEMO_AGENTS.length} agents, ${DEMO_POLICIES.length} authorities, 1 delegation, ${DEMO_EVENTS.length} simulated events and 3 alerts.`,
  };
}

/** Removes only rows tagged is_demo for this workspace. */
export async function clearDemoWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<DemoActionResult> {
  const eventCount = await admin
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("is_demo", true);
  if (eventCount.error && isMissingSchema(eventCount.error)) return { error: MIGRATION_HINT };

  const removed = eventCount.count ?? 0;

  const steps = [
    admin.from("alerts").delete().eq("workspace_id", workspaceId).eq("is_demo", true),
    admin.from("authority_decisions").delete().eq("workspace_id", workspaceId).eq("is_demo", true),
    admin.from("usage_events").delete().eq("workspace_id", workspaceId).eq("is_demo", true),
  ];
  for (const step of steps) {
    const result = await step;
    if (result.error && isMissingSchema(result.error)) return { error: MIGRATION_HINT };
  }

  // Deleting demo agents cascades policies, versions, delegations and keys.
  const agents = await admin.from("agents").delete().eq("workspace_id", workspaceId).eq("is_demo", true);
  if (agents.error && isMissingSchema(agents.error)) return { error: MIGRATION_HINT };

  return {
    message:
      removed > 0
        ? `Removed demo data, including ${removed} simulated telemetry event${removed === 1 ? "" : "s"}.`
        : "No demo data was present.",
  };
}
