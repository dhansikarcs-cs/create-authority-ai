import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Shared aggregation for the Resource Intelligence pages.
 *
 * Everything here is derived from telemetry rows that were actually written to
 * `usage_events`. Nothing is synthesised in the UI: if there is no telemetry the
 * totals are zero and the pages say so explicitly.
 */

export const RESOURCE_CATEGORIES = ["compute", "financial", "tokens", "tools", "data"] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

export interface CategoryConfig {
  slug: ResourceCategory;
  label: string;
  eventType: "compute_usage" | "financial" | "token_usage" | "tool_call" | "data_access";
  unit: string;
  blurb: string;
  detail: string;
}

export const CATEGORY_CONFIG: Record<ResourceCategory, CategoryConfig> = {
  compute: {
    slug: "compute",
    label: "Compute",
    eventType: "compute_usage",
    unit: "seconds",
    blurb: "CPU, GPU and wall-clock compute consumed by agent workloads.",
    detail: "Compute is charged in seconds. CPU and GPU seconds are summed into the same cumulative budget.",
  },
  financial: {
    slug: "financial",
    label: "Financial",
    eventType: "financial",
    unit: "USD",
    blurb: "Money-moving actions and provider spend, attributed to the authorising agent.",
    detail: "Amounts are recorded per event. A per-action ceiling and a cumulative spend budget can both apply.",
  },
  tokens: {
    slug: "tokens",
    label: "Tokens & models",
    eventType: "token_usage",
    unit: "tokens",
    blurb: "Model input and output tokens across providers and models.",
    detail: "Input and output tokens are summed into a single token budget per authority.",
  },
  tools: {
    slug: "tools",
    label: "Tools & APIs",
    eventType: "tool_call",
    unit: "calls",
    blurb: "Tool and API invocations made by agents, counted against tool-call budgets.",
    detail: "Each tool call counts once against the tool-call budget for the authority that permitted it.",
  },
  data: {
    slug: "data",
    label: "Data access",
    eventType: "data_access",
    unit: "reads",
    blurb: "Data resources read or written by agents.",
    detail: "Data access is recorded with the resource and operation so authority can be checked against what was touched.",
  },
};

export function isResourceCategory(value: string): value is ResourceCategory {
  return (RESOURCE_CATEGORIES as readonly string[]).includes(value);
}

export interface UsageEventRow {
  id: string;
  agent_id: string | null;
  event_type: string;
  source: "observed" | "estimated" | "simulated";
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  compute_seconds: number | null;
  cpu_seconds: number | null;
  gpu_seconds: number | null;
  memory_mb: number | null;
  amount: number | null;
  currency: string | null;
  tool_name: string | null;
  api_endpoint: string | null;
  data_resource: string | null;
  data_operation: string | null;
  status: string;
  enforcement_code: string | null;
  is_demo: boolean;
  created_at: string;
}

export interface AgentConsumption {
  agentId: string;
  agentName: string;
  tokens: number;
  computeSeconds: number;
  amount: number;
  toolCalls: number;
  dataAccesses: number;
  events: number;
  demo: boolean;
}

export interface ResourceSummary {
  totals: {
    tokens: number;
    computeSeconds: number;
    amount: number;
    toolCalls: number;
    dataAccesses: number;
    events: number;
    blocked: number;
  };
  bySource: Record<"observed" | "estimated" | "simulated", number>;
  byAgent: AgentConsumption[];
  byProvider: { provider: string; events: number; amount: number; tokens: number; computeSeconds: number }[];
  byModel: { model: string; events: number; tokens: number }[];
  byTool: { tool: string; events: number }[];
  byDataResource: { resource: string; operations: number }[];
  events: UsageEventRow[];
}

const EVENT_COLUMNS =
  "id, agent_id, event_type, source, provider, model, input_tokens, output_tokens, compute_seconds, cpu_seconds, gpu_seconds, memory_mb, amount, currency, tool_name, api_endpoint, data_resource, data_operation, status, enforcement_code, is_demo, created_at";

export async function loadUsageEvents(
  supabase: SupabaseClient,
  workspaceId: string,
  since: Date,
  eventType?: CategoryConfig["eventType"],
): Promise<UsageEventRow[]> {
  let query = supabase
    .from("usage_events")
    .select(EVENT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(20000);
  if (eventType) query = query.eq("event_type", eventType);
  const { data } = await query;
  return (data as UsageEventRow[] | null) ?? [];
}

export function emptySummary(): ResourceSummary {
  return {
    totals: { tokens: 0, computeSeconds: 0, amount: 0, toolCalls: 0, dataAccesses: 0, events: 0, blocked: 0 },
    bySource: { observed: 0, estimated: 0, simulated: 0 },
    byAgent: [],
    byProvider: [],
    byModel: [],
    byTool: [],
    byDataResource: [],
    events: [],
  };
}

/** Aggregates already-loaded events. Agent names are resolved separately. */
export function summarise(
  rows: UsageEventRow[],
  agentNames: Map<string, { name: string; demo: boolean }>,
): ResourceSummary {
  const summary = emptySummary();
  summary.events = rows;

  const agents = new Map<string, AgentConsumption>();
  const providers = new Map<string, { events: number; amount: number; tokens: number; computeSeconds: number }>();
  const models = new Map<string, { events: number; tokens: number }>();
  const tools = new Map<string, number>();
  const dataResources = new Map<string, number>();

  for (const row of rows) {
    const tokens = Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
    const compute =
      Number(row.compute_seconds ?? 0) + Number(row.cpu_seconds ?? 0) + Number(row.gpu_seconds ?? 0);
    const amount = Number(row.amount ?? 0);

    summary.totals.tokens += tokens;
    summary.totals.computeSeconds += compute;
    summary.totals.amount += amount;
    summary.totals.events += 1;
    if (row.event_type === "tool_call") summary.totals.toolCalls += 1;
    if (row.event_type === "data_access") summary.totals.dataAccesses += 1;
    if (row.status === "blocked") summary.totals.blocked += 1;
    if (row.source in summary.bySource) summary.bySource[row.source] += 1;

    if (row.agent_id) {
      const entry =
        agents.get(row.agent_id) ??
        {
          agentId: row.agent_id,
          agentName: agentNames.get(row.agent_id)?.name ?? "Unknown agent",
          tokens: 0,
          computeSeconds: 0,
          amount: 0,
          toolCalls: 0,
          dataAccesses: 0,
          events: 0,
          demo: agentNames.get(row.agent_id)?.demo ?? row.is_demo,
        };
      entry.tokens += tokens;
      entry.computeSeconds += compute;
      entry.amount += amount;
      if (row.event_type === "tool_call") entry.toolCalls += 1;
      if (row.event_type === "data_access") entry.dataAccesses += 1;
      entry.events += 1;
      agents.set(row.agent_id, entry);
    }

    if (row.provider) {
      const entry = providers.get(row.provider) ?? { events: 0, amount: 0, tokens: 0, computeSeconds: 0 };
      entry.events += 1;
      entry.amount += amount;
      entry.tokens += tokens;
      entry.computeSeconds += compute;
      providers.set(row.provider, entry);
    }

    if (row.model) {
      const entry = models.get(row.model) ?? { events: 0, tokens: 0 };
      entry.events += 1;
      entry.tokens += tokens;
      models.set(row.model, entry);
    }

    if (row.tool_name) tools.set(row.tool_name, (tools.get(row.tool_name) ?? 0) + 1);
    if (row.data_resource) dataResources.set(row.data_resource, (dataResources.get(row.data_resource) ?? 0) + 1);
  }

  summary.byAgent = Array.from(agents.values()).sort(
    (a, b) =>
      b.amount - a.amount ||
      b.tokens - a.tokens ||
      b.computeSeconds - a.computeSeconds ||
      b.events - a.events,
  );
  summary.byProvider = Array.from(providers.entries())
    .map(([provider, value]) => ({ provider, ...value }))
    .sort((a, b) => b.events - a.events);
  summary.byModel = Array.from(models.entries())
    .map(([model, value]) => ({ model, ...value }))
    .sort((a, b) => b.tokens - a.tokens);
  summary.byTool = Array.from(tools.entries())
    .map(([tool, events]) => ({ tool, events }))
    .sort((a, b) => b.events - a.events);
  summary.byDataResource = Array.from(dataResources.entries())
    .map(([resource, operations]) => ({ resource, operations }))
    .sort((a, b) => b.operations - a.operations);

  return summary;
}

/** The per-event magnitude in the category's native unit, for tables. */
export function eventMagnitude(row: UsageEventRow, category: ResourceCategory): number {
  switch (category) {
    case "tokens":
      return Number(row.input_tokens ?? 0) + Number(row.output_tokens ?? 0);
    case "compute":
      return Number(row.compute_seconds ?? 0) + Number(row.cpu_seconds ?? 0) + Number(row.gpu_seconds ?? 0);
    case "financial":
      return Number(row.amount ?? 0);
    case "tools":
      return 1;
    case "data":
      return 1;
  }
}

export async function loadAgentNames(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<Map<string, { name: string; demo: boolean }>> {
  const { data } = await supabase
    .from("agents")
    .select("id, display_name, is_demo")
    .eq("workspace_id", workspaceId);
  const map = new Map<string, { name: string; demo: boolean }>();
  for (const row of (data as { id: string; display_name: string; is_demo: boolean }[] | null) ?? []) {
    map.set(row.id, { name: row.display_name, demo: row.is_demo });
  }
  return map;
}
