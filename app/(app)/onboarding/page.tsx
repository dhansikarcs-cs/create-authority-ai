import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  Circle,
  FileCheck2,
  KeyRound,
  Plug,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { isExpired } from "@/lib/app/format";
import { PageHeader, Panel, ProgressBar, SectionHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Workspace setup · CREATE" };

type AgentRow = { id: string; display_name: string; status: string };
type PolicyRow = {
  id: string;
  name: string;
  agent_id: string;
  expires_at: string;
  revoked_at: string | null;
  budget_amount?: number | null;
  max_tokens?: number | null;
  max_compute_seconds?: number | null;
  max_tool_calls?: number | null;
};

function hasBoundary(policy: PolicyRow): boolean {
  return [policy.budget_amount, policy.max_tokens, policy.max_compute_seconds, policy.max_tool_calls].some(
    (value) => value !== null && value !== undefined,
  );
}

export default async function OnboardingPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [agentsRes, decisionsRes, telemetryProbe, alertsRes] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, status")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase.from("authority_decisions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    // Body request so a missing table (migration 0002 not applied) surfaces an error, not a false 204.
    supabase.from("usage_events").select("id", { count: "exact" }).eq("workspace_id", workspaceId).limit(1),
    supabase.from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("status", "open"),
  ]);

  const schemaReady = !telemetryProbe.error;

  let policies: PolicyRow[] = [];
  const policiesWithBudgets = await supabase
    .from("authority_policies")
    .select("id, name, agent_id, expires_at, revoked_at, budget_amount, max_tokens, max_compute_seconds, max_tool_calls")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true });
  if (policiesWithBudgets.error) {
    const policiesBase = await supabase
      .from("authority_policies")
      .select("id, name, agent_id, expires_at, revoked_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true });
    policies = (policiesBase.data as PolicyRow[] | null) ?? [];
  } else {
    policies = (policiesWithBudgets.data as PolicyRow[] | null) ?? [];
  }

  const agents = (agentsRes.data as AgentRow[] | null) ?? [];
  const livePolicies = policies.filter((policy) => !policy.revoked_at && !isExpired(policy.expires_at));
  const decisions = decisionsRes.count ?? 0;
  const telemetry = telemetryProbe.count ?? 0;
  const openAlerts = alertsRes.count ?? 0;
  const firstPolicy = livePolicies[0] ?? null;

  interface Step {
    title: string;
    description: string;
    done: boolean;
    blocked?: boolean;
    href: string;
    action: string;
  }

  const steps: Step[] = [
    {
      title: "Workspace created",
      description: `You are working in “${context.workspace.name}”. Rename it or review access at any time.`,
      done: true,
      href: "/settings",
      action: "Review settings",
    },
    {
      title: "Register your first agent",
      description: "A durable identity for the agent whose actions and consumption you want to govern.",
      done: agents.length > 0,
      href: "/agents/new",
      action: agents.length > 0 ? "Register another" : "Register an agent",
    },
    {
      title: "Grant human authority",
      description: "A person defines the permitted actions, resources, ceiling and expiry for that agent.",
      done: livePolicies.length > 0,
      href: agents.length > 0 ? "/authority/new" : "/agents/new",
      action: agents.length > 0 ? "Grant authority" : "Register an agent first",
    },
    {
      title: "Define resource boundaries",
      description: "Set cumulative spend, token, compute or tool-call budgets in the same grant.",
      done: policies.some(hasBoundary),
      blocked: !schemaReady,
      href: firstPolicy ? `/authority/${firstPolicy.id}/edit` : "/authority/new",
      action: firstPolicy ? "Edit boundaries" : "Grant authority",
    },
    {
      title: "Connect agent for automatic monitoring",
      description: "Add the CREATE guard to your agent so every action is checked against authority/policy and recorded automatically.",
      done: telemetry > 0 || decisions > 0,
      blocked: livePolicies.length === 0,
      href: "/integrations",
      action: telemetry > 0 ? "View live monitor" : "Connect agent",
    },
    {
      title: "Confirm continuous monitoring",
      description: "See live decisions, authority continuity, and resource consumption as your agent runs.",
      done: telemetry > 0,
      blocked: !schemaReady,
      href: telemetry > 0 ? "/activity" : "/integrations",
      action: telemetry > 0 ? "Open live monitor" : "Setup guide",
    },
  ];

  const completed = steps.filter((step) => step.done).length;
  const pct = Math.round((completed / steps.length) * 100);
  const nextStep = steps.find((step) => !step.done);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace onboarding"
        title="Bring your first agent under authority"
        description="Finish the real journey at your own pace: register an agent, grant a scoped authority, set boundaries, then record a decision. Nothing here blocks you from exploring."
        actions={
          <>
            <Link href="/overview" className="btn btn-ghost">
              Skip to overview
            </Link>
            <Link href="/settings" className="btn btn-secondary">
              <Sparkles className="h-3.5 w-3.5" />
              Demo data
            </Link>
          </>
        }
      />

      <Panel className="p-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-semibold tracking-tight text-white">{pct}%</p>
              <p className="text-[11px] text-slate-500">
                {completed} of {steps.length} steps complete
              </p>
            </div>
            <div className="mt-3 max-w-md">
              <ProgressBar value={pct} tone={pct === 100 ? "success" : "accent"} />
            </div>
            <p className="mt-3 text-[11.5px] leading-5 text-slate-500">
              {nextStep
                ? `Next: ${nextStep.title.toLowerCase()}.`
                : "Setup is complete. You can keep operating from the command centre."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
            <span className="rounded-full border border-white/[0.08] px-2.5 py-1">{agents.length} agents</span>
            <span className="rounded-full border border-white/[0.08] px-2.5 py-1">{livePolicies.length} live policies</span>
            <span className="rounded-full border border-white/[0.08] px-2.5 py-1">{decisions} decisions</span>
            <span className="rounded-full border border-white/[0.08] px-2.5 py-1">{telemetry} usage events</span>
          </div>
        </div>
      </Panel>

      {!schemaReady ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-4 py-3 text-[11.5px] leading-5 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Resource telemetry and budgets need migration 0002 applied to your database. Registering agents, granting
            authority and verifying actions already work without it.
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {steps.map((step, index) => (
          <StepCard key={step.title} step={step} index={index} />
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <Panel className="p-5">
          <SectionHeader
            title="The first complete journey"
            description="This sequence proves the product works end to end."
          />
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {[
              { icon: Building2, text: "Create or enter a workspace" },
              { icon: Bot, text: "Register an agent identity" },
              { icon: ShieldCheck, text: "Grant authority + policy/ethics boundaries" },
              { icon: KeyRound, text: "Issue an agent key for the gateway" },
              { icon: Plug, text: "Connect the guard SDK for automatic monitoring" },
              { icon: Activity, text: "Agent actions are checked & recorded continuously" },
              { icon: FileCheck2, text: "Review decisions and evidence in the audit trail" },
              { icon: AlertTriangle, text: "Triage violations and authority drift as alerts" },
            ].map((item, index) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.text}
                  className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.015] px-3 py-2.5"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03] text-[9px] font-semibold text-slate-500">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span className="text-[11px] leading-4 text-slate-400">{item.text}</span>
                </li>
              );
            })}
          </ol>
        </Panel>

        <Panel className="p-5">
          <SectionHeader title="Where things live" description="The workspace is organised by responsibility." />
          <ul className="mt-4 space-y-2.5 text-[11.5px] leading-5 text-slate-400">
            {[
              ["Agents", "/agents", "Identity, status and current authority."],
              ["Authority", "/authority", "Grants, versions, revocation and expiry."],
              ["Policies & boundaries", "/policies", "Per-action ceilings and cumulative budgets."],
              ["Resources", "/resources", "Recorded consumption by type and agent."],
              ["Live monitor", "/activity", "Continuous authority/policy decisions and usage."],
              ["Manual check", "/verify", "Test a request against stored authority (secondary)."],
              ["Alerts & audit", "/alerts", "Violations, interventions and preserved decisions."],
            ].map(([label, href, text]) => (
              <li key={label} className="flex items-start justify-between gap-3">
                <div>
                  <Link href={href} className="font-medium text-slate-200 hover:text-cyan-200">
                    {label}
                  </Link>
                  <p className="mt-0.5 text-[10.5px] text-slate-600">{text}</p>
                </div>
                <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-700" />
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/settings" className="btn btn-secondary">
              <Settings className="h-3.5 w-3.5" />
              Issue an agent key
            </Link>
            <Link href="/integrations" className="btn btn-ghost">
              Gateway contract
            </Link>
          </div>
        </Panel>
      </div>

      {openAlerts > 0 ? (
        <Panel className="flex flex-col gap-3 border-amber-400/20 bg-amber-400/[0.04] p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] text-amber-100">
            {openAlerts} open alert{openAlerts === 1 ? "" : "s"} are waiting for review.
          </p>
          <Link href="/alerts" className="btn btn-secondary shrink-0">
            Review alerts
          </Link>
        </Panel>
      ) : null}
    </div>
  );
}

function StepCard({ step, index }: { step: { title: string; description: string; done: boolean; blocked?: boolean; href: string; action: string }; index: number }) {
  return (
    <div
      className={
        step.done
          ? "flex flex-col rounded-xl border border-emerald-400/15 bg-emerald-400/[0.025] p-4"
          : "flex flex-col rounded-xl border border-white/[0.07] bg-white/[0.015] p-4"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 text-[10px] font-semibold tracking-[0.16em] text-slate-600">
            {String(index + 1).padStart(2, "0")}
          </span>
          <div>
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-slate-100">
              {step.title}
              {step.done ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              ) : step.blocked ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-slate-600" />
              )}
            </p>
            <p className="mt-1 text-[10.5px] leading-4 text-slate-500">{step.description}</p>
          </div>
        </div>
        <span
          className={
            step.done
              ? "shrink-0 rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] px-2 py-0.5 text-[9px] text-emerald-200"
              : step.blocked
                ? "shrink-0 rounded-full border border-amber-400/25 bg-amber-400/[0.07] px-2 py-0.5 text-[9px] text-amber-200"
                : "shrink-0 rounded-full border border-white/[0.09] px-2 py-0.5 text-[9px] text-slate-500"
          }
        >
          {step.done ? "Done" : step.blocked ? "Blocked" : "To do"}
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Link
          href={step.href}
          className={step.done ? "btn btn-secondary" : step.blocked ? "btn btn-secondary" : "btn btn-primary"}
        >
          {step.action}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
