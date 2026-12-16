import type { Metadata } from "next";
import Link from "next/link";
import {
  Building2,
  Fingerprint,
  KeyRound,
  Plug,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatRelative } from "@/lib/app/format";
import { Badge, DemoBadge, EmptyState, PageHeader, Panel, SectionHeader, tdClass, thClass } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { ApiKeyForm, DemoDataActions, WorkspaceForm, type AgentOption } from "./settings-forms";
import { revokeApiKey } from "./actions";

export const metadata: Metadata = { title: "Settings · CREATE" };

type AgentRow = {
  id: string;
  display_name: string;
  external_id: string;
  status: string;
  is_demo: boolean;
};

type KeyRow = {
  id: string;
  agent_id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export default async function SettingsPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [agentsRes, keysRes, demoProbe] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, status, is_demo")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase
      .from("api_keys")
      .select("id, agent_id, name, key_prefix, last_used_at, revoked_at, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }),
    supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("is_demo", true),
  ]);

  const agents = (agentsRes.data as AgentRow[] | null) ?? [];
  const keys = (keysRes.data as KeyRow[] | null) ?? [];
  const hasDemo = (demoProbe.count ?? 0) > 0;
  const agentNames = new Map(agents.map((agent) => [agent.id, agent]));

  const agentOptions: AgentOption[] = agents.map((agent) => ({
    id: agent.id,
    displayName: agent.display_name,
    externalId: agent.external_id,
    status: agent.status,
    isDemo: agent.is_demo,
  }));

  const activeKeys = keys.filter((key) => !key.revoked_at);
  const revokedKeys = keys.filter((key) => key.revoked_at);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuration"
        title="Workspace settings"
        description="Identity, credentials and demo data for this workspace. Keys are shown once and stored only as hashes; demo rows are always labelled."
        actions={
          <Link href="/integrations" className="btn btn-secondary">
            <Plug className="h-3.5 w-3.5" />
            Integrations
          </Link>
        }
      />

      {!context.isAdmin ? (
        <div className="rounded-lg border border-amber-400/25 bg-amber-400/[0.05] px-4 py-3 text-[12px] leading-5 text-amber-200">
          You are signed in as a {context.role}. Workspace changes and agent keys require an owner or admin.
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <Panel className="p-5">
          <SectionHeader
            title="Workspace"
            description="The name every member sees. Renaming records the change against this workspace."
          />
          <div className="mt-4">
            {context.isAdmin ? (
              <WorkspaceForm initialName={context.workspace.name} />
            ) : (
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                <p className="text-[10px] uppercase tracking-[0.16em] text-slate-600">Workspace name</p>
                <p className="mt-1 text-sm text-slate-200">{context.workspace.name}</p>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="p-5">
          <SectionHeader title="Your access" description="Who you are in this workspace." />
          <dl className="mt-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <div>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-slate-600">Signed in as</dt>
                <dd className="mt-0.5 text-[12px] text-slate-200">{context.user.email ?? "No email on this account"}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <div>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-slate-600">Role</dt>
                <dd className="mt-0.5">
                  <Badge tone={context.isAdmin ? "accent" : "neutral"}>{context.role}</Badge>
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Fingerprint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <div className="min-w-0">
                <dt className="text-[10px] uppercase tracking-[0.16em] text-slate-600">Workspace id</dt>
                <dd className="mt-0.5 break-all font-mono text-[10.5px] text-slate-400">{context.workspace.id}</dd>
              </div>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel className="p-5">
        <SectionHeader
          title="Demo data"
          description="Explore the product with a coherent, clearly labelled dataset. Nothing here is presented as observed production activity."
          action={hasDemo ? <DemoBadge /> : undefined}
        />
        <div className="mt-4">
          {context.isAdmin ? (
            <DemoDataActions hasDemo={hasDemo} />
          ) : (
            <p className="text-[11.5px] leading-5 text-slate-500">
              {hasDemo
                ? "This workspace currently contains demo data. An owner or admin can remove it."
                : "No demo data is present in this workspace."}
            </p>
          )}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="p-5">
          <SectionHeader
            title="Agent API keys"
            description="Authenticate the gateway to one agent identity. Only a hash and prefix are stored; the full key is returned once."
            action={
              <Badge tone={activeKeys.length > 0 ? "success" : "muted"}>
                {activeKeys.length} active
              </Badge>
            }
          />
          <div className="mt-4">
            {context.isAdmin ? (
              <ApiKeyForm agents={agentOptions} />
            ) : (
              <p className="text-[11.5px] leading-5 text-slate-500">
                Only owners and admins can view or issue agent keys.
              </p>
            )}
          </div>
        </div>

        {activeKeys.length === 0 && revokedKeys.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState
              icon={KeyRound}
              title="No agent keys yet"
              description="A key binds gateway traffic to one agent identity. Issue one above, then submit events to POST /api/v1/events."
              compact
              action={
                <Link href="/integrations" className="btn btn-ghost">
                  Gateway contract
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className={thClass}>Key</th>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Last used</th>
                  <th className={thClass}>Issued</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {[...activeKeys, ...revokedKeys].map((key) => {
                  const agent = agentNames.get(key.agent_id);
                  return (
                    <tr key={key.id}>
                      <td className={tdClass}>
                        <div className="flex items-center gap-2">
                          <KeyRound className="h-3.5 w-3.5 text-slate-600" />
                          <div className="min-w-0">
                            <p className="truncate text-[12px] text-slate-200">{key.name}</p>
                            <p className="font-mono text-[10px] text-slate-600">{key.key_prefix}…</p>
                          </div>
                        </div>
                      </td>
                      <td className={tdClass}>
                        {agent ? (
                          <Link href={`/agents/${agent.id}`} className="hover:text-cyan-200">
                            <span className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-300">
                              {agent.display_name}
                              {agent.is_demo ? <DemoBadge /> : null}
                            </span>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-600">Unknown agent</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        <Badge tone={key.revoked_at ? "danger" : "success"}>{key.revoked_at ? "Revoked" : "Active"}</Badge>
                      </td>
                      <td className={tdClass}>
                        <span
                          className="text-[11px] text-slate-400"
                          title={key.last_used_at ? formatDateTime(key.last_used_at) : undefined}
                        >
                          {key.last_used_at ? formatRelative(key.last_used_at) : "Never"}
                        </span>
                      </td>
                      <td className={tdClass}>
                        <span className="text-[11px] text-slate-500">{formatRelative(key.created_at)}</span>
                      </td>
                      <td className={tdClass}>
                        {context.isAdmin && !key.revoked_at ? (
                          <form action={revokeApiKey}>
                            <input type="hidden" name="keyId" value={key.id} />
                            <ConfirmButton
                              message={`Revoke "${key.name}"? Any runtime using it will be refused immediately.`}
                              className="btn btn-danger"
                            >
                              Revoke
                            </ConfirmButton>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel className="p-5">
          <SectionHeader
            title="Ingestion endpoint"
            description="The one path that writes real telemetry today."
          />
          <div className="mt-4 rounded-lg border border-white/[0.08] bg-black/30 p-4">
            <p className="font-mono text-[11px] text-emerald-200">POST /api/v1/events</p>
            <pre className="mt-3 overflow-x-auto text-[10.5px] leading-5 text-slate-400">
{`Authorization: Bearer create_<key>
Content-Type: application/json

{
  "event_type": "token_usage",
  "action": "read_invoice",
  "resource": "invoices",
  "model": "gpt-4.1",
  "input_tokens": 1840,
  "output_tokens": 320
}`}
            </pre>
          </div>
          <p className="mt-3 text-[10.5px] leading-4 text-slate-600">
            The gateway evaluates the event against trusted authority, records the decision, and returns{" "}
            <span className="font-mono text-slate-500">200</span> when allowed or{" "}
            <span className="font-mono text-slate-500">403</span> when denied.
          </p>
        </Panel>

        <Panel className="p-5">
          <SectionHeader title="Working rules" description="Non-negotiable properties of this system." />
          <ul className="mt-4 space-y-2.5">
            {[
              "Authorization is deterministic. A model may propose, never decide.",
              "Unknown usage fails closed instead of being treated as zero.",
              "Denied events are recorded with their enforcement code.",
              "Demo and simulated data are labelled everywhere they appear.",
              "No key, hash or service credential is ever sent to the browser.",
            ].map((rule) => (
              <li key={rule} className="flex items-start gap-2 text-[11.5px] leading-5 text-slate-500">
                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
                {rule}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center gap-2 text-[10.5px] text-slate-600">
            <Sparkles className="h-3 w-3" />
            Demo data can be added and removed without touching real records.
          </div>
        </Panel>
      </div>
    </div>
  );
}
