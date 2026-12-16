import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BrainCircuit,
  ChevronRight,
  CircleDollarSign,
  Cpu,
  Database,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import {
  CATEGORY_CONFIG,
  eventMagnitude,
  isResourceCategory,
  loadAgentNames,
  loadUsageEvents,
  summarise,
  type ResourceCategory,
} from "@/lib/app/resources";
import { formatCompact, formatCurrency, formatDateTime, formatRelative, humanize } from "@/lib/app/format";
import { Badge, DemoBadge, EmptyState, Meter, PageHeader, Panel, ProgressBar, tdClass, thClass, type Tone } from "@/components/ui";

const CATEGORY_ICON: Record<ResourceCategory, typeof Cpu> = {
  compute: Cpu,
  financial: CircleDollarSign,
  tokens: BrainCircuit,
  tools: Wrench,
  data: Database,
};

const SOURCE_TONE: Record<string, Tone> = {
  observed: "success",
  estimated: "info",
  simulated: "warning",
};

const WINDOW_DAYS = 30;

type PolicyRow = {
  id: string;
  agent_id: string;
  name: string;
  budget_amount: number | null;
  max_tokens: number | null;
  max_compute_seconds: number | null;
  max_tool_calls: number | null;
  max_amount: number | null;
  expires_at: string;
  revoked_at: string | null;
  agents: { display_name: string } | { display_name: string }[] | null;
};

function agentName(value: PolicyRow["agents"]): string {
  if (!value) return "Unknown agent";
  const entry = Array.isArray(value) ? value[0] : value;
  return entry?.display_name ?? "Unknown agent";
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params;
  if (!isResourceCategory(category)) return { title: "Resources · CREATE" };
  return { title: `${CATEGORY_CONFIG[category].label} · CREATE` };
}

export default async function ResourceCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  if (!isResourceCategory(category)) notFound();

  const config = CATEGORY_CONFIG[category];
  const Icon = CATEGORY_ICON[category];
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const [rows, agentNames, policiesRes] = await Promise.all([
    loadUsageEvents(supabase, workspaceId, since, config.eventType),
    loadAgentNames(supabase, workspaceId),
    supabase
      .from("authority_policies")
      .select(
        "id, agent_id, name, budget_amount, max_tokens, max_compute_seconds, max_tool_calls, max_amount, expires_at, revoked_at, agents ( display_name )",
      )
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
  ]);

  const summary = summarise(rows, agentNames);
  const policies = (policiesRes.data as PolicyRow[] | null) ?? [];

  const usageByAgent = new Map(summary.byAgent.map((agent) => [agent.agentId, agent]));
  const budgetRows = policies.filter((policy) => {
    switch (category) {
      case "financial":
        return policy.budget_amount !== null || policy.max_amount !== null;
      case "tokens":
        return policy.max_tokens !== null;
      case "compute":
        return policy.max_compute_seconds !== null;
      case "tools":
        return policy.max_tool_calls !== null;
      case "data":
        return false;
    }
  });

  const headline =
    category === "financial"
      ? formatCurrency(summary.totals.amount)
      : category === "compute"
        ? `${formatCompact(summary.totals.computeSeconds)}s`
        : category === "tokens"
          ? formatCompact(summary.totals.tokens)
          : category === "tools"
            ? formatCompact(summary.totals.toolCalls)
            : formatCompact(summary.totals.dataAccesses);

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/resources" className="hover:text-slate-300">
          Resources
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-slate-400">{config.label}</span>
      </nav>

      <PageHeader
        eyebrow="Resource intelligence"
        title={config.label}
        description={config.blurb}
        actions={
          <Link href="/resources" className="btn btn-secondary">
            <ArrowLeft className="h-3.5 w-3.5" />
            All resources
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="flex items-center justify-between p-4">
          <div>
            <p className="text-[11px] text-slate-500">{config.unit} this window</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-100">{headline}</p>
          </div>
          <Icon className="h-4 w-4 text-slate-600" />
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Recorded events</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-100">{summary.totals.events}</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Blocked events</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${summary.totals.blocked > 0 ? "text-rose-200" : "text-slate-100"}`}>
            {summary.totals.blocked}
          </p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[11px] text-slate-500">Agents attributed</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-100">{summary.byAgent.length}</p>
        </Panel>
      </div>

      {summary.totals.events === 0 ? (
        <Panel className="p-6">
          <EmptyState
            icon={Icon}
            title={`No ${config.label.toLowerCase()} telemetry in this window`}
            description={`${config.detail} Nothing has been recorded for this category yet, so there is no consumption to report.`}
            action={
              <Link href="/integrations" className="btn btn-secondary">
                How ingestion works
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-5">
            <Panel className="overflow-hidden">
              <div className="p-5">
                <h2 className="text-sm font-semibold text-white">Consumption by agent</h2>
                <p className="mt-1 text-xs text-slate-500">Each row is an agent identity the telemetry was attributed to.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="data">
                  <thead>
                    <tr>
                      <th className={thClass}>Agent</th>
                      <th className={thClass}>Events</th>
                      <th className={thClass}>{config.unit}</th>
                      <th className={thClass}>Source trust</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byAgent.map((agent) => {
                      const value =
                        category === "financial"
                          ? formatCurrency(agent.amount)
                          : category === "compute"
                            ? `${formatCompact(agent.computeSeconds)}s`
                            : category === "tokens"
                              ? formatCompact(agent.tokens)
                              : category === "tools"
                                ? formatCompact(agent.toolCalls)
                                : formatCompact(agent.dataAccesses);
                      return (
                        <tr key={agent.agentId}>
                          <td className={tdClass}>
                            <Link href={`/agents/${agent.agentId}`} className="flex items-center gap-2 hover:text-cyan-200">
                              <span className="text-[12px] text-slate-200">{agent.agentName}</span>
                              {agent.demo ? <DemoBadge /> : null}
                            </Link>
                          </td>
                          <td className={tdClass}>{agent.events}</td>
                          <td className={tdClass}>{value}</td>
                          <td className={tdClass}>
                            <span className="text-[10.5px] text-slate-500">Attributed through gateway</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel className="overflow-hidden">
              <div className="p-5">
                <h2 className="text-sm font-semibold text-white">Recent {config.label.toLowerCase()} events</h2>
                <p className="mt-1 text-xs text-slate-500">Newest first. Blocked rows include the enforcement code.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="data">
                  <thead>
                    <tr>
                      <th className={thClass}>When</th>
                      <th className={thClass}>Agent</th>
                      <th className={thClass}>Detail</th>
                      <th className={thClass}>Amount</th>
                      <th className={thClass}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.events.slice(0, 30).map((event) => (
                      <tr key={event.id}>
                        <td className={tdClass}>
                          <span className="text-[10.5px] text-slate-500" title={formatDateTime(event.created_at)}>
                            {formatRelative(event.created_at)}
                          </span>
                        </td>
                        <td className={tdClass}>
                          {event.agent_id ? (
                            <Link href={`/agents/${event.agent_id}`} className="text-[11.5px] text-slate-300 hover:text-cyan-200">
                              {agentNames.get(event.agent_id)?.name ?? "Unknown agent"}
                            </Link>
                          ) : (
                            <span className="text-[11px] text-slate-600">No agent</span>
                          )}
                        </td>
                        <td className={tdClass}>
                          <span className="line-clamp-2 max-w-xs text-[11px] text-slate-500">
                            {[
                              event.provider,
                              event.model,
                              event.tool_name,
                              event.data_resource,
                              event.data_operation,
                              event.api_endpoint,
                            ]
                              .filter(Boolean)
                              .join(" · ") || humanize(event.event_type)}
                          </span>
                        </td>
                        <td className={tdClass}>
                          <span className="text-[11.5px] text-slate-300">
                            {category === "financial"
                              ? formatCurrency(event.amount)
                              : category === "compute"
                                ? `${formatCompact(eventMagnitude(event, "compute"))}s`
                                : category === "tokens"
                                  ? formatCompact(eventMagnitude(event, "tokens"))
                                  : category === "tools"
                                    ? "1 call"
                                    : "1 access"}
                          </span>
                        </td>
                        <td className={tdClass}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={event.status === "blocked" ? "danger" : event.status === "error" ? "warning" : "success"}>
                              {event.status}
                            </Badge>
                            <Badge tone={SOURCE_TONE[event.source] ?? "muted"}>{event.source}</Badge>
                          </div>
                          {event.enforcement_code ? (
                            <p className="mt-1 font-mono text-[9.5px] text-slate-600">{event.enforcement_code}</p>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          <div className="space-y-5">
            <Panel className="p-5">
              <h2 className="text-sm font-semibold text-white">Source mix</h2>
              <p className="mt-1 text-xs text-slate-500">Observed is measured. Estimated is derived. Simulated is synthetic.</p>
              <div className="mt-4 space-y-3">
                {(["observed", "estimated", "simulated"] as const).map((source) => {
                  const count = summary.bySource[source];
                  const pct = summary.totals.events > 0 ? Math.round((count / summary.totals.events) * 100) : 0;
                  return (
                    <div key={source}>
                      <div className="flex items-center justify-between text-[11px]">
                        <Badge tone={SOURCE_TONE[source]}>{source}</Badge>
                        <span className="tabular-nums text-slate-500">
                          {count} · {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <ProgressBar value={pct} tone={SOURCE_TONE[source]} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            {category !== "data" ? (
              <Panel className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-cyan-200" />
                  Budget context
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Live authorities that constrain this category. Usage is the same 30-day window as the tables.
                </p>
                {budgetRows.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 text-[11px] leading-5 text-slate-600">
                    No live policy sets a {config.label.toLowerCase()} budget. Consumption is recorded but not capped for this
                    category.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {budgetRows.slice(0, 6).map((policy) => {
                      const usage = usageByAgent.get(policy.agent_id);
                      const used =
                        category === "financial"
                          ? usage?.amount ?? 0
                          : category === "tokens"
                            ? usage?.tokens ?? 0
                            : category === "compute"
                              ? usage?.computeSeconds ?? 0
                              : usage?.toolCalls ?? 0;
                      const limit =
                        category === "financial"
                          ? policy.budget_amount === null
                            ? null
                            : Number(policy.budget_amount)
                          : category === "tokens"
                            ? policy.max_tokens === null
                              ? null
                              : Number(policy.max_tokens)
                            : category === "compute"
                              ? policy.max_compute_seconds === null
                                ? null
                                : Number(policy.max_compute_seconds)
                              : policy.max_tool_calls === null
                                ? null
                                : Number(policy.max_tool_calls);
                      return (
                        <li key={policy.id}>
                          <Link
                            href={`/authority/${policy.id}`}
                            className="flex items-center justify-between gap-2 text-[11.5px] text-slate-300 hover:text-cyan-200"
                          >
                            <span className="truncate">{agentName(policy.agents)}</span>
                            <span className="shrink-0 text-[10px] text-slate-600">{policy.name}</span>
                          </Link>
                          <div className="mt-1.5">
                            <Meter
                              label={config.label}
                              used={used}
                              limit={limit}
                              format={(value) =>
                                category === "financial"
                                  ? formatCurrency(value)
                                  : category === "compute"
                                    ? `${formatCompact(value)}s`
                                    : formatCompact(value)
                              }
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            ) : (
              <Panel className="p-5">
                <h2 className="text-sm font-semibold text-white">Data resources touched</h2>
                <p className="mt-1 text-xs text-slate-500">Aggregated by resource name across the window.</p>
                {summary.byDataResource.length === 0 ? (
                  <p className="mt-4 text-[11px] text-slate-600">No data resource names were recorded.</p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {summary.byDataResource.slice(0, 10).map((item) => (
                      <li key={item.resource} className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="truncate text-slate-300">{item.resource}</span>
                        <span className="shrink-0 tabular-nums text-slate-500">{item.operations}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}

            {category === "tokens" ? (
              <Breakdown
                title="By model"
                empty="No model names were recorded."
                rows={summary.byModel.map((item) => ({
                  label: item.model,
                  value: formatCompact(item.tokens),
                  meta: `${item.events} events`,
                }))}
              />
            ) : category === "tools" ? (
              <Breakdown
                title="By tool"
                empty="No tool names were recorded."
                rows={summary.byTool.map((item) => ({ label: item.tool, value: formatCompact(item.events), meta: "calls" }))}
              />
            ) : (
              <Breakdown
                title="By provider"
                empty="No provider was recorded."
                rows={summary.byProvider.map((item) => ({
                  label: item.provider,
                  value: category === "financial" ? formatCurrency(item.amount) : formatCompact(item.events),
                  meta: `${item.events} events`,
                }))}
              />
            )}

            <Panel className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Reading this page</p>
              <p className="mt-2 text-[11px] leading-5 text-slate-500">{config.detail}</p>
              <p className="mt-2 text-[11px] leading-5 text-slate-600">
                The gateway enforces budgets with trusted usage at decision time. These figures are an operator view over the
                trailing {WINDOW_DAYS} days, not the enforcement source.
              </p>
            </Panel>
          </div>
        </div>
      )}

      <p className="flex items-center gap-1.5 text-[11px] leading-5 text-slate-600">
        <Activity className="h-3 w-3" />
        Window: last {WINDOW_DAYS} days · derived only from recorded telemetry.
      </p>
    </div>
  );
}

function Breakdown({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: { label: string; value: string; meta: string }[];
}) {
  return (
    <Panel className="p-5">
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-[11px] text-slate-600">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.slice(0, 8).map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="truncate text-slate-300">{row.label}</span>
              <span className="shrink-0 text-right">
                <span className="tabular-nums text-slate-400">{row.value}</span>
                <span className="ml-1.5 text-[10px] text-slate-600">{row.meta}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
