import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { PageHeader, Panel } from "@/components/ui";
import { NewAgentForm } from "./new-agent-form";

export const metadata: Metadata = { title: "Register agent · CREATE" };

export default async function NewAgentPage() {
  const context = await requireWorkspace();

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <Link href="/agents" className="hover:text-slate-300">
          Agent fleet
        </Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-slate-400">Register</span>
      </nav>

      <PageHeader
        eyebrow="Agent intelligence"
        title="Register an agent"
        description="Identity first. Registering an agent does not grant it any authority — you assign purpose, actions, resources and budgets separately."
      />

      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <Panel className="p-6">
          <NewAgentForm />
        </Panel>

        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-cyan-200" />
              What happens next
            </h2>
            <ol className="mt-4 space-y-3">
              {[
                {
                  title: "Grant human authority",
                  body: "A named principal assigns allowed actions, resources, budgets and an expiry.",
                },
                {
                  title: "Issue a gateway key",
                  body: "The agent receives a hashed API key used to submit actions and telemetry.",
                },
                {
                  title: "Enforce deterministically",
                  body: "Each action is checked against the live policy, delegation chain and recorded usage.",
                },
              ].map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-[10px] font-semibold text-slate-400">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-[12.5px] font-medium text-slate-200">{step.title}</p>
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-600">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel className="p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Workspace</p>
            <p className="mt-2 text-sm font-medium text-white">{context.workspace.name}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-600">
              The agent is registered inside this workspace and isolated from every other tenant by row-level security.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
