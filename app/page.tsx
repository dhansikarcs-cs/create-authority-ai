import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  BrainCircuit,
  Building2,
  Check,
  CircleDollarSign,
  Cpu,
  Database,
  FileCheck2,
  Fingerprint,
  FlaskConical,
  GitBranch,
  KeyRound,
  Layers,
  LockKeyhole,
  Network,
  ScanSearch,
  ScrollText,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { ModuleShowcase, WorkspacePreview } from "@/components/marketing/product-preview";

export const metadata: Metadata = {
  title: "CREATE — The Unified Authority Intelligence System",
  description:
    "CREATE helps organizations manage agent permissions, monitor resource consumption, trace delegation, and enforce human-defined boundaries across autonomous AI systems.",
};

const CAPABILITIES = [
  {
    icon: Bot,
    title: "Agent intelligence",
    text: "A real registry of agent identities, status and current authority — not a list of example scenarios.",
    href: "/agents",
  },
  {
    icon: ShieldCheck,
    title: "Human authority management",
    text: "Humans grant scoped actions, resources and ceilings. Agents never grant themselves permission.",
    href: "/authority",
  },
  {
    icon: GitBranch,
    title: "Delegation & lineage",
    text: "Trace how authority narrows from a parent agent to a delegated subagent, and revoke it at the source.",
    href: "/delegation",
  },
  {
    icon: Cpu,
    title: "Compute & resource monitoring",
    text: "Attribute CPU, GPU and wall-clock seconds to the authority that permitted the workload.",
    href: "/resources/compute",
  },
  {
    icon: CircleDollarSign,
    title: "Financial authority",
    text: "Record spend against the agent and the policy version that allowed it. No money is moved by CREATE.",
    href: "/resources/financial",
  },
  {
    icon: BrainCircuit,
    title: "Token & model usage",
    text: "Aggregate input and output tokens by provider, model and agent, against cumulative token budgets.",
    href: "/resources/tokens",
  },
  {
    icon: Wrench,
    title: "Tool & API monitoring",
    text: "Count tool invocations and see which authority allowed each call before it happened.",
    href: "/resources/tools",
  },
  {
    icon: Database,
    title: "Data access monitoring",
    text: "Record which data resource was read or written, by which agent, under which grant.",
    href: "/resources/data",
  },
  {
    icon: ScanSearch,
    title: "Policy enforcement",
    text: "A deterministic engine evaluates scope, expiry, revocation, delegation and budgets. Fail closed.",
    href: "/policies",
  },
  {
    icon: ScrollText,
    title: "Audit & evidence integrity",
    text: "Every decision keeps its policy version, reason, enforcement code and the identity behind it.",
    href: "/audit",
  },
];

const FAMILY = [
  { name: "CREATE", role: "The unified authority intelligence platform", accent: true },
  { name: "AuthorityCheck", role: "Authority verification and enforcement" },
  { name: "OPAL", role: "Authority lifecycle and delegation" },
  { name: "Resource Intelligence", role: "Compute, financial, token and tool consumption" },
  { name: "Evidence Integrity", role: "Authorization lineage and audit evidence" },
];

const SOLUTIONS = [
  {
    icon: Building2,
    title: "AI platform teams",
    text: "Ship autonomous workflows without losing the boundary between reasoning and permission.",
    points: [
      "Register each agent identity",
      "Define action and resource scope",
      "Route protected actions through the gateway",
      "Watch authority and consumption in one place",
    ],
  },
  {
    icon: CircleDollarSign,
    title: "Finance & operations",
    text: "Connect every payment proposal and model bill to the human grant that made it possible.",
    points: [
      "Per-action amount ceilings",
      "Cumulative spend and token budgets",
      "Test boundaries before deployment",
      "Investigate overruns with full context",
    ],
  },
  {
    icon: ShieldCheck,
    title: "Security & risk",
    text: "See delegation, denial and revocation as first-class evidence, not scattered log lines.",
    points: [
      "Trace authority lineage",
      "Review blocked attempts",
      "Preserve versioned evidence",
      "Intervene without guessing",
    ],
  },
];

const STEPS = [
  {
    n: "01",
    title: "Register an AI agent",
    text: "Create a durable agent identity in your workspace.",
    href: "/agents/new",
  },
  {
    n: "02",
    title: "Assign human-granted authority",
    text: "A person defines the scope, ceiling and expiry.",
    href: "/authority/new",
  },
  {
    n: "03",
    title: "Define resource boundaries",
    text: "Spend, tokens, compute and tool-call budgets.",
    href: "/budgets",
  },
  {
    n: "04",
    title: "Instrument agent activity",
    text: "Send normalized events to the authenticated gateway.",
    href: "/integrations",
  },
  {
    n: "05",
    title: "Evaluate actions & consumption",
    text: "The deterministic engine checks trusted storage.",
    href: "/verify",
  },
  {
    n: "06",
    title: "Monitor compliance",
    text: "Resource pages aggregate only recorded telemetry.",
    href: "/resources",
  },
  {
    n: "07",
    title: "Investigate & restrict",
    text: "Triage alerts, revoke authority, keep the evidence.",
    href: "/alerts",
  },
];

const SECURITY = [
  {
    icon: Fingerprint,
    title: "Deterministic by design",
    text: "A language model may propose an action. It never decides whether the action is authorized.",
  },
  {
    icon: LockKeyhole,
    title: "Fail closed",
    text: "Missing usage, unreadable expiry or an unresolvable parent produces a denial — never a silent allow.",
  },
  {
    icon: Layers,
    title: "Versioned human grants",
    text: "Every policy change is recorded. Decisions reference the exact policy version that was evaluated.",
  },
  {
    icon: Users,
    title: "Workspace isolation",
    text: "Postgres row-level security and membership checks keep tenants separated by default.",
  },
  {
    icon: FileCheck2,
    title: "Evidence first",
    text: "A decision that cannot be recorded is not treated as authorized. The gateway returns an error instead.",
  },
  {
    icon: KeyRound,
    title: "Secrets stay server-side",
    text: "Agent keys are shown once and stored as hashes. Service credentials never reach the browser.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#07090e]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] grid-glow" />
      <div className="pointer-events-none absolute -top-56 left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-cyan-500/[0.07] blur-[130px]" />

      <SiteHeader />

      <main className="relative">
        {/* Hero */}
        <section className="mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:px-8 lg:pb-28 lg:pt-24">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.14em] text-cyan-100">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              Control the authority behind autonomous AI
            </div>
            <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.06] tracking-[-0.045em] text-white sm:text-5xl lg:text-[60px]">
              Your AI agents can act. Make sure they have the <span className="text-cyan-200">authority.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-7 text-slate-400">
              CREATE gives organizations a unified way to manage agent permissions, monitor resource consumption, trace
              delegation, and enforce human-defined boundaries across autonomous AI systems.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="btn btn-primary px-5 py-3 text-[13px]">
                Create workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#platform" className="btn btn-secondary px-5 py-3 text-[13px]">
                Explore the platform
              </a>
            </div>
            <div className="mt-9 flex flex-wrap gap-x-6 gap-y-2.5 text-[11px] text-slate-500">
              {["Deterministic decisions", "Fail-closed enforcement", "Workspace-isolated"].map((item) => (
                <span key={item} className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-cyan-300" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 rounded-[2rem] bg-cyan-400/[0.05] blur-3xl" />
            <div className="relative">
              <WorkspacePreview />
            </div>
          </div>
        </section>

        {/* Product family */}
        <section className="border-y border-white/[0.06] bg-white/[0.012]">
          <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">
              One platform. Four capabilities.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {FAMILY.map((item) => (
                <div
                  key={item.name}
                  className={
                    item.accent
                      ? "rounded-xl border border-cyan-300/20 bg-cyan-300/[0.04] p-4"
                      : "rounded-xl border border-white/[0.07] bg-white/[0.015] p-4"
                  }
                >
                  <p className={item.accent ? "text-[12px] font-semibold text-cyan-100" : "text-[12px] font-semibold text-slate-200"}>
                    {item.name}
                  </p>
                  <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">{item.role}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="platform" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="eyebrow">The platform</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              One control plane for authority and consumption.
            </h2>
            <p className="mt-4 text-sm leading-7 text-slate-400">
              CREATE connects identity, permission, resource use and evidence. Each module is a working surface in the
              authenticated workspace, not a marketing illustration.
            </p>
          </div>

          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {CAPABILITIES.map((capability) => {
              const Icon = capability.icon;
              return (
                <Link
                  key={capability.title}
                  href={capability.href}
                  className="group flex flex-col rounded-xl border border-white/[0.07] bg-white/[0.015] p-4 transition hover:border-cyan-300/25 hover:bg-cyan-300/[0.025]"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03]">
                    <Icon className="h-4 w-4 text-slate-400 transition group-hover:text-cyan-200" />
                  </span>
                  <h3 className="mt-4 text-[12.5px] font-semibold leading-5 text-slate-100">{capability.title}</h3>
                  <p className="mt-2 flex-1 text-[10.5px] leading-4 text-slate-500">{capability.text}</p>
                  <span className="mt-4 flex items-center gap-1 text-[10px] font-medium text-slate-600 transition group-hover:text-cyan-200">
                    Open module
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Inside the workspace */}
        <section className="border-y border-white/[0.06] bg-[#0a0e15]">
          <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-24">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <p className="eyebrow">Inside the workspace</p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  A working operating surface.
                </h2>
                <p className="mt-4 text-sm leading-7 text-slate-400">
                  Sign in to an operational environment: persistent agents, versioned authority, delegation lineage,
                  telemetry, alerts and an audit trail. Empty workspaces stay honest and tell you what to do next.
                </p>
              </div>
              <Link href="/register" className="btn btn-primary shrink-0">
                Create your workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-10">
              <ModuleShowcase />
            </div>
            <p className="mt-4 text-[10.5px] text-slate-600">
              Illustrative module previews. Records shown in the app come from your workspace or are clearly labelled demo
              data.
            </p>
          </div>
        </section>

        {/* Solutions */}
        <section id="solutions" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="eyebrow">Solutions</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Built for the teams accountable for agents.
            </h2>
            <p className="mt-4 text-sm leading-7 text-slate-400">
              The same facts serve engineering, finance and risk: who authorized this agent, what did it consume, and was
              that within the boundary a human set?
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-3">
            {SOLUTIONS.map((solution) => {
              const Icon = solution.icon;
              return (
                <div key={solution.title} className="rounded-2xl border border-white/[0.07] bg-white/[0.015] p-6">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-300/15 bg-cyan-300/[0.05]">
                    <Icon className="h-4 w-4 text-cyan-200" />
                  </span>
                  <h3 className="mt-5 text-sm font-semibold text-white">{solution.title}</h3>
                  <p className="mt-2 text-[12px] leading-5 text-slate-500">{solution.text}</p>
                  <ul className="mt-5 space-y-2">
                    {solution.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-[11.5px] leading-5 text-slate-400">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-cyan-300" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-24 border-y border-white/[0.06] bg-white/[0.012]">
          <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-24">
            <div className="max-w-2xl">
              <p className="eyebrow">How it works</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                From agent identity to enforceable evidence.
              </h2>
              <p className="mt-4 text-sm leading-7 text-slate-400">
                This is the real workflow the product is built around. You can finish it end to end in a fresh workspace.
              </p>
            </div>

            <ol className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.n} className={index === 6 ? "sm:col-span-2 lg:col-span-1" : undefined}>
                  <Link
                    href={step.href}
                    className="group flex h-full flex-col rounded-xl border border-white/[0.07] bg-[#0a0e15] p-4 transition hover:border-cyan-300/25"
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold tracking-[0.16em] text-cyan-200">{step.n}</span>
                      <ArrowUpRight className="h-3 w-3 text-slate-700 transition group-hover:text-cyan-200" />
                    </span>
                    <span className="mt-3 text-[12.5px] font-medium text-slate-100">{step.title}</span>
                    <span className="mt-1.5 text-[10.5px] leading-4 text-slate-500">{step.text}</span>
                  </Link>
                </li>
              ))}
            </ol>

            <div className="mt-8 flex flex-col items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-5 py-4 sm:flex-row sm:items-center">
              <p className="flex items-start gap-2.5 text-[11.5px] leading-5 text-slate-500">
                <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-200" />
                Want to test a policy before applying it? The Policy Testing Playground runs fixed scenarios through the
                same deterministic engine.
              </p>
              <Link href="/playground" className="btn btn-secondary shrink-0">
                Open playground
              </Link>
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 lg:px-8 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="eyebrow">Security model</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Authority you can audit.
              </h2>
              <p className="mt-4 text-sm leading-7 text-slate-400">
                CREATE is designed around one rule: an AI system may propose, but a human-granted policy decides. Every
                safeguard below is enforced in code or in the database, not just described on this page.
              </p>
              <div className="mt-7 rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
                <p className="flex items-center gap-2 text-[11px] font-semibold text-amber-100">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Enforcement boundary
                </p>
                <p className="mt-2 text-[11px] leading-5 text-amber-200/75">
                  CREATE enforces decisions for traffic submitted through the authenticated ingestion gateway and the
                  verification console. It does not claim to block actions on platforms it is not connected to.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {SECURITY.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="rounded-xl border border-white/[0.07] bg-white/[0.015] p-4">
                    <Icon className="h-4 w-4 text-cyan-200" />
                    <h3 className="mt-3 text-[12px] font-semibold text-slate-100">{item.title}</h3>
                    <p className="mt-1.5 text-[10.5px] leading-4 text-slate-500">{item.text}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t border-white/[0.06]">
          <div className="relative mx-auto max-w-7xl overflow-hidden px-5 py-20 lg:px-8 lg:py-24">
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[680px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-400/[0.06] blur-[110px]" />
            <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <p className="eyebrow">Get started</p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Bring human authority into your AI infrastructure.
                </h2>
                <p className="mt-4 text-sm leading-7 text-slate-400">
                  Create a workspace, register your first agent, grant scoped authority and see the first decision
                  recorded. Invite-only beta.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/register" className="btn btn-primary px-5 py-3 text-[13px]">
                  Create your workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/login" className="btn btn-secondary px-5 py-3 text-[13px]">
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] bg-[#06080c]">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 lg:grid-cols-[1.2fr_1fr_1fr_1fr] lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-300/[0.09]">
                <ShieldCheck className="h-4 w-4 text-cyan-200" />
              </span>
              <span className="text-[13px] font-semibold tracking-[0.22em] text-white">CREATE</span>
            </div>
            <p className="mt-3 max-w-xs text-[11px] leading-5 text-slate-500">
              The Unified Authority Intelligence System for autonomous AI.
            </p>
            <p className="mt-4 max-w-xs text-[10px] leading-4 text-slate-600">
              Research foundation: Human Authority in Evolving Autonomous AI Systems.
            </p>
          </div>

          <FooterColumn
            title="Platform"
            links={[
              ["Overview", "/overview"],
              ["Agent fleet", "/agents"],
              ["Authority", "/authority"],
              ["Policies & boundaries", "/policies"],
              ["Resources", "/resources"],
              ["Audit & evidence", "/audit"],
            ]}
          />
          <FooterColumn
            title="Capabilities"
            links={[
              ["AuthorityCheck", "/verify"],
              ["OPAL lifecycle", "/lifecycle"],
              ["Delegation graph", "/delegation"],
              ["Budgets & limits", "/budgets"],
              ["Integrations", "/integrations"],
              ["Policy playground", "/playground"],
            ]}
          />
          <FooterColumn
            title="Access"
            links={[
              ["Sign in", "/login"],
              ["Create workspace", "/register"],
              ["Security model", "/#security"],
              ["Alerts", "/alerts"],
              ["Settings", "/settings"],
            ]}
          />
        </div>
        <div className="border-t border-white/[0.05]">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-5 py-5 text-[10px] text-slate-600 sm:flex-row lg:px-8">
            <p>© {new Date().getFullYear()} CREATE. AuthorityCheck is the verification and enforcement capability within CREATE.</p>
            <p className="flex items-center gap-1.5">
              <Network className="h-3 w-3" /> Built for organizations operating autonomous agents.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">{title}</p>
      <ul className="mt-3 space-y-2">
        {links.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className="text-[11px] text-slate-500 transition hover:text-slate-200">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
