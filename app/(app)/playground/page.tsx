import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FlaskConical, ScanSearch, ShieldCheck } from "lucide-react";
import { DemoVerifier } from "@/components/demo-verifier";
import { PageHeader, Panel, SectionHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Policy testing playground · CREATE" };

export default function PlaygroundPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human authority"
        title="Policy testing playground"
        description="Try fixed authority scenarios against the same deterministic engine used in production. Optional, isolated from your workspace, and never presented as live enforcement."
        actions={
          <>
            <Link href="/verify" className="btn btn-secondary">
              <ScanSearch className="h-3.5 w-3.5" />
              Verify a real policy
            </Link>
            <Link href="/authority/new" className="btn btn-primary">
              Grant authority
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <DemoVerifier />

        <div className="space-y-5">
          <Panel className="p-5">
            <SectionHeader
              title="What this proves"
              description="The playground exercises the authorization rules, not an external tool."
            />
            <ul className="mt-4 space-y-2.5 text-[11.5px] leading-5 text-slate-400">
              {[
                "Scope, action and resource checks are deterministic.",
                "Revoked and expired authority is denied.",
                "A delegated agent cannot exceed its narrowed scope.",
                "Money-moving actions require an explicit amount.",
                "Usage that cannot be read fails closed.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-200" />
                  {item}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="p-5">
            <SectionHeader
              title="Playground vs. production"
              description="A verification result alone is not enforcement."
            />
            <div className="mt-4 space-y-3 text-[11.5px] leading-5 text-slate-500">
              <p>
                <span className="font-medium text-slate-300">Playground:</span> fixed sample policies, no workspace reads
                or writes, no external action.
              </p>
              <p>
                <span className="font-medium text-slate-300">Verification console:</span> stored workspace authority,
                audited decision rows, still no external execution.
              </p>
              <p>
                <span className="font-medium text-slate-300">Gateway:</span> authenticates a bound agent key, evaluates
                trusted authority, records evidence, and returns the outcome to the caller.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/verify" className="btn btn-secondary">
                Open verification console
              </Link>
              <Link href="/integrations" className="btn btn-ghost">
                Gateway contract
              </Link>
            </div>
          </Panel>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-4">
            <p className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
              <FlaskConical className="h-3.5 w-3.5 text-cyan-200" />
              Keep the playground small
            </p>
            <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">
              It exists to help you understand a boundary before you create a real policy. The product centre is the
              workspace: agents, authority, resources, alerts and evidence.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
