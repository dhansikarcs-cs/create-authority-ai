import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  CircleSlash,
  Database,
  KeyRound,
  Plug,
  Radio,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { requireWorkspace } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { formatRelative } from "@/lib/app/format";
import { Badge, EmptyState, PageHeader, Panel, SectionHeader, tdClass, thClass, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Connect agent · Remit" };

type SourceRow = {
  key: string;
  name: string;
  category: string;
  status: "available" | "locked";
  description: string;
  detail: string;
  icon: typeof Plug;
};

const SOURCES: SourceRow[] = [
  {
    key: "gateway",
    name: "Remit ingestion gateway",
    category: "Telemetry",
    status: "available",
    description: "Your agent runtime reports every action and resource event automatically with a hashed key.",
    detail: "Every event is evaluated by the deterministic policy/authority engine and written to the audit trail with its source label.",
    icon: Server,
  },
  {
    key: "sdk",
    name: "Python / Node guard SDK (snippet)",
    category: "Automatic monitoring",
    status: "available",
    description: "A thin wrapper you drop into your agent to auto-report actions, tool calls, tokens and spend.",
    detail: "No framework lock-in. The SDK calls the gateway before/around actions so authority is checked and recorded continuously.",
    icon: Terminal,
  },
  {
    key: "heartbeat",
    name: "Heartbeat endpoint",
    category: "Liveness",
    status: "available",
    description: "An idle agent can update last-seen without reporting an action.",
    detail: "Liveness only: no authority decision, no alert and no budget consumed. Monitoring derives Reporting / Quiet / Silent from real gateway signals.",
    icon: Radio,
  },
  {
    key: "manual",
    name: "Manual check console",
    category: "Testing",
    status: "available",
    description: "A human submits an action to test a policy without wiring a runtime.",
    detail: "Useful for setup and debugging. Not the primary monitoring path.",
    icon: ShieldCheck,
  },
  {
    key: "providers",
    name: "Model provider connectors",
    category: "Direct pull",
    status: "locked",
    description: "OpenAI, Anthropic, Google and other model billing APIs.",
    detail: "Not implemented. Remit does not pull provider usage or pretend a connection exists.",
    icon: Plug,
  },
  {
    key: "cloud",
    name: "Cloud compute connectors",
    category: "Direct pull",
    status: "locked",
    description: "AWS, GCP and Azure compute and cost exports.",
    detail: "Not implemented. Compute must currently be reported by the agent runtime/SDK.",
    icon: Database,
  },
  {
    key: "payments",
    name: "Payment and banking connectors",
    category: "Direct action",
    status: "locked",
    description: "Stripe, bank or ERP execution.",
    detail:
      "Not implemented. Remit decides and records authority; it never moves real money.",
    icon: CircleSlash,
  },
];

const SOURCE_TONE: Record<SourceRow["status"], Tone> = {
  available: "success",
  locked: "muted",
};

const PYTHON_SDK = `# remit_guard.py — drop-in automatic monitoring (Python)
import os, requests

REMIT_URL = os.environ["REMIT_URL"]            # e.g. https://your-remit-host
REMIT_KEY = os.environ["REMIT_AGENT_KEY"]      # remit_... (shown once in Settings)

class RemitGuard:
    def __init__(self, agent_external_id: str, *, url=None, key=None, timeout=10.0):
        self.agent = agent_external_id          # must match the registered external_id
        self.url = (url or REMIT_URL).rstrip("/")
        self.key = key or REMIT_KEY
        self.timeout = timeout
        self.h = {"Authorization": f"Bearer {self.key}", "Content-Type": "application/json"}

    def check(self, action, resource, *, event_type="tool_call", amount=None,
              input_tokens=None, output_tokens=None, compute_seconds=None,
              tool_name=None, data_resource=None, data_operation=None,
              provider=None, model=None, request_id=None):
        """Check authority first; raise on deny. The gateway records the evidence."""
        body = {"agent": self.agent, "event_type": event_type, "source": "observed",
                "action": action, "resource": resource, "amount": amount,
                "input_tokens": input_tokens, "output_tokens": output_tokens,
                "compute_seconds": compute_seconds, "tool_name": tool_name,
                "data_resource": data_resource, "data_operation": data_operation,
                "provider": provider, "model": model, "request_id": request_id}
        body = {k: v for k, v in body.items() if v is not None}
        r = requests.post(f"{self.url}/api/v1/events", headers=self.h,
                          json=body, timeout=self.timeout)
        decision = r.json()
        if r.status_code == 403 or not decision.get("allowed", False):
            raise PermissionError(f"Remit denied {action}: {decision.get('reason')}")
        if r.status_code >= 400:
            raise RuntimeError(f"Remit gateway error {r.status_code}: {decision}")
        return decision

    def heartbeat(self):
        """Liveness only: no decision, no budget use. Call every 60s while idle."""
        r = requests.post(f"{self.url}/api/v1/heartbeat", headers=self.h,
                          timeout=self.timeout)
        r.raise_for_status()
        return r.json()

# Usage inside your agent:
guard = RemitGuard("invoice-agent")

guard.check("prepare_payment", "payments", amount=2500, event_type="financial")
guard.check("read_invoice", "invoices", tool_name="erp.lookup", event_type="tool_call",
            input_tokens=1840, output_tokens=320)
guard.heartbeat()  # keeps the agent visible in monitoring even with no actions`;

const NODE_SDK = `// remit-guard.mjs — drop-in automatic monitoring (Node/TS)
const REMIT_URL = process.env.REMIT_URL;        // e.g. https://your-remit-host
const REMIT_KEY = process.env.REMIT_AGENT_KEY;  // remit_...

export function createGuard({ agent, url = REMIT_URL, key = REMIT_KEY, timeoutMs = 10000 }) {
  const base = String(url).endsWith("/") ? String(url).slice(0, -1) : String(url);
  const headers = { Authorization: \`Bearer \${key}\`, "Content-Type": "application/json" };

  return {
    async check({ action, resource, event_type = "tool_call", amount, input_tokens,
      output_tokens, compute_seconds, tool_name, data_resource, data_operation,
      provider, model, request_id }) {
      const body = { agent, action, resource, event_type, source: "observed", amount,
        input_tokens, output_tokens, compute_seconds, tool_name, data_resource,
        data_operation, provider, model, request_id };
      for (const k of Object.keys(body)) if (body[k] == null) delete body[k];
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeoutMs);
      let res, decision;
      try {
        res = await fetch(\`\${base}/api/v1/events\`, {
          method: "POST", headers, body: JSON.stringify(body), signal: controller.signal,
        });
        decision = await res.json();
      } finally { clearTimeout(t); }
      if (res.status === 403 || !decision.allowed) throw new Error(\`Remit denied \${action}: \${decision.reason}\`);
      if (!res.ok) throw new Error(\`Remit gateway error \${res.status}\`);
      return decision;
    },

    async heartbeat() {
      // Liveness only: no decision, no budget use. Call every 60s while idle.
      const res = await fetch(\`\${base}/api/v1/heartbeat\`, { method: "POST", headers });
      if (!res.ok) throw new Error(\`Remit heartbeat failed \${res.status}\`);
      return res.json();
    },
  };
}

const guard = createGuard({ agent: "invoice-agent" });
await guard.check({ action: "prepare_payment", resource: "payments", amount: 2500, event_type: "financial" });
setInterval(() => guard.heartbeat().catch(() => {}), 60_000);`;

export default async function IntegrationsPage() {
  const context = await requireWorkspace();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [keysRes, eventsRes, lastEventRes, lastKeyUseRes] = await Promise.all([
    supabase
      .from("api_keys")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null),
    supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("usage_events")
      .select("created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("api_keys")
      .select("last_used_at")
      .eq("workspace_id", workspaceId)
      .not("last_used_at", "is", null)
      .order("last_used_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const activeKeys = keysRes.count ?? 0;
  const eventCount = eventsRes.count ?? 0;
  const lastEvent = (lastEventRes.data as { created_at: string } | null)?.created_at ?? null;
  const lastKeyUse = (lastKeyUseRes.data as { last_used_at: string } | null)?.last_used_at ?? null;
  const lastSignal = [lastEvent, lastKeyUse]
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

  const gatewayState: { label: string; tone: Tone; detail: string } =
    eventCount > 0
      ? {
          label: "Monitoring live — events received",
          tone: "success",
          detail: `${eventCount} event${eventCount === 1 ? "" : "s"} recorded${lastEvent ? ` · last ${formatRelative(lastEvent)}` : ""}. Every event was evaluated against authority policy.`,
        }
      : lastSignal
        ? {
            label: "Agent heartbeat received — waiting for first action",
            tone: "info",
            detail: `Last gateway signal ${formatRelative(lastSignal)}. Wrap an action with the guard so authority can be evaluated and evidence recorded.`,
          }
        : activeKeys > 0
          ? {
              label: "Ready — waiting for first gateway signal",
              tone: "info",
              detail: `${activeKeys} active key${activeKeys === 1 ? "" : "s"} issued. Drop the SDK into your agent so actions and heartbeats are reported automatically.`,
            }
          : {
              label: "Not connected — automatic monitoring is off",
              tone: "warning",
              detail: "Issue an agent key and add the guard SDK to your agent runtime. Until then, Remit can only do manual checks.",
            };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuration"
        title="Connect an agent for automatic monitoring"
        description="This is how Remit monitors an agent continuously. Your agent reports every action through the gateway; Remit evaluates policy, ethics boundaries and authority continuity, then records the verdict. No manual pasting."
        actions={
          <Link href="/settings" className="btn btn-primary">
            <KeyRound className="h-3.5 w-3.5" />
            Issue an agent key
          </Link>
        }
      />

      <Panel className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            className={
              gatewayState.tone === "success"
                ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-400/[0.08]"
                : gatewayState.tone === "info"
                  ? "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/25 bg-sky-400/[0.08]"
                  : "mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/[0.08]"
            }
          >
            {gatewayState.tone === "success" ? (
              <Radio className="h-4 w-4 text-emerald-200" />
            ) : (
              <Plug className={`h-4 w-4 ${gatewayState.tone === "info" ? "text-sky-200" : "text-amber-200"}`} />
            )}
          </span>
          <div>
            <p className="text-sm font-medium text-white">{gatewayState.label}</p>
            <p className="mt-0.5 text-xs text-slate-500">{gatewayState.detail}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge tone="neutral">{activeKeys} active keys</Badge>
          <Badge tone={eventCount > 0 ? "success" : "muted"}>{eventCount} events recorded</Badge>
          <Link href="/activity" className="text-cyan-200 hover:text-cyan-100">
            Live monitor
          </Link>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-200">Step 1</p>
          <h3 className="mt-2 text-sm font-semibold text-white">Register agent + grant authority</h3>
          <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">Define who the agent is and what it is allowed to do: actions, resources, spend/token/compute limits, expiry, delegation.</p>
          <Link href="/agents/new" className="mt-3 inline-flex text-[11px] font-medium text-cyan-200 hover:text-cyan-100">Register an agent <ArrowRight className="ml-1 inline h-3 w-3" /></Link>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-200">Step 2</p>
          <h3 className="mt-2 text-sm font-semibold text-white">Issue an agent key</h3>
          <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">Create a key in Settings. The key is bound to one agent; the workspace and identity are resolved server-side (never trusted from the client).</p>
          <Link href="/settings" className="mt-3 inline-flex text-[11px] font-medium text-cyan-200 hover:text-cyan-100">Open settings <ArrowRight className="ml-1 inline h-3 w-3" /></Link>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-200">Step 3</p>
          <h3 className="mt-2 text-sm font-semibold text-white">Drop in the guard SDK</h3>
          <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">Wrap actions with the guard and call <span className="font-mono text-slate-300">heartbeat()</span> on an interval. Actions are checked and recorded; heartbeats keep an idle agent visible as reporting.</p>
          <span className="mt-3 inline-flex text-[11px] font-medium text-emerald-200">Python recommended · Node supported</span>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel className="p-5">
          <SectionHeader
            title="Python guard (recommended)"
            description="Best for most AI agent stacks (LangChain/LangGraph, CrewAI, AutoGen, custom Python agents). Wrap each action so it is checked and recorded automatically."
          />
          <div className="mt-4 rounded-lg border border-white/[0.08] bg-black/30 p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-mono text-[11px] text-emerald-200">python · automatic authority check</p>
              <span className="text-[10px] text-slate-600">copy into your agent</span>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap text-[10.5px] leading-5 text-slate-400">{PYTHON_SDK}</pre>
          </div>
        </Panel>

        <Panel className="p-5">
          <SectionHeader
            title="Node / TypeScript guard"
            description="Same contract for JS/TS agent runtimes. One function, automatic policy + authority check and evidence record per action."
          />
          <div className="mt-4 rounded-lg border border-white/[0.08] bg-black/30 p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-mono text-[11px] text-emerald-200">node · automatic authority check</p>
              <span className="text-[10px] text-slate-600">copy into your agent</span>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap text-[10.5px] leading-5 text-slate-400">{NODE_SDK}</pre>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <Panel className="p-5">
          <SectionHeader
            title="Response modes (automatic)"
            description="Remit doesn't just log — it responds. The mode depends on the decision."
          />
          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-rose-400/20 bg-rose-400/[0.04] p-3">
              <p className="text-[11.5px] font-medium text-rose-100">Stop + alert (blocked)</p>
              <p className="mt-1 text-[10.5px] leading-4 text-slate-400">When authority/policy/budget fails, the gateway returns <span className="font-mono">403</span>, the guard SDK stops the action, and an alert is raised for a human. The agent cannot proceed.</p>
            </div>
            <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.04] p-3">
              <p className="text-[11.5px] font-medium text-amber-100">Alert only (allowed, needs review)</p>
              <p className="mt-1 text-[10.5px] leading-4 text-slate-400">When an action is allowed but complex/high-risk (sensitive/high-value), it proceeds but Remit raises a review alert so a human can see it. Preference never overrides authority/policy.</p>
            </div>
            <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.04] p-3">
              <p className="text-[11.5px] font-medium text-emerald-100">Allow (simple, in-scope)</p>
              <p className="mt-1 text-[10.5px] leading-4 text-slate-400">Simple routine action within authority/policy/budget — allowed and recorded. User preference may apply.</p>
            </div>
          </div>
        </Panel>

        <Panel className="p-5">
          <SectionHeader
            title="Easy connect (copy-paste)"
            description="Minimum to get automatic monitoring working."
          />
          <div className="mt-4 space-y-3 text-[11px] text-slate-400">
            <div className="rounded-lg border border-white/[0.08] bg-black/20 p-3">
              <p className="text-slate-300">1) Set env vars</p>
              <pre className="mt-2 whitespace-pre-wrap font-mono text-[10.5px] text-slate-400">{`REMIT_URL=https://your-app.vercel.app\nREMIT_AGENT_KEY=remit_...   (Settings → Create agent key)`}</pre>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-black/20 p-3">
              <p className="text-slate-300">2) Add the guard (Python)</p>
              <pre className="mt-2 whitespace-pre-wrap font-mono text-[10.5px] text-slate-400">{`pip install requests\n# copy sdk/python/remit_guard.py into your agent\nfrom remit_guard import RemitGuard\nguard = RemitGuard("invoice-agent")\nguard.check("read_invoice","invoices")  # auto-checked + recorded\nguard.heartbeat()  # every 60s: stay visible while idle`}</pre>
            </div>
            <p className="text-[10.5px] text-slate-500">That’s it. Every wrapped action is checked + recorded; a heartbeat keeps idle agents visible. Denied actions throw. Complex allowed actions raise a review alert.</p>
            <div className="flex gap-2">
              <Link href="/settings" className="btn btn-primary">Issue key</Link>
              <Link href="/agents/new" className="btn btn-secondary">Register agent</Link>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <Panel className="p-5">
          <SectionHeader
            title="What gets monitored automatically"
            description="Every event goes through the same deterministic engine. No manual review required for the check itself."
          />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <MonitorItem ok title="Authority continuity" body="Is this agent still within the human-granted authority right now? Expiry, revocation, delegation and scope are checked on every action." />
            <MonitorItem ok title="Agent liveness" body="Heartbeats and actions update last-seen. Views show Reporting / Quiet / Silent / No telemetry from real gateway signals — never from demo rows." />
            <MonitorItem ok title="Policy & ethics boundaries" body="Allowed/denied actions and resources, approval boundaries, and per-action limits. (Ethics rule profiles extend this — next slice.)" />
            <MonitorItem ok title="Resource consumption" body="Tokens, compute, tool calls, data access and spend — attributed to the agent and counted against budgets." />
            <MonitorItem ok title="Evidence & audit" body="Every allow/deny decision and usage event is recorded with reason, policy version and timestamp." />
          </div>
          <p className="mt-4 text-[10.5px] leading-5 text-slate-600">
            <span className="text-slate-400">How it works:</span> the agent calls the gateway before an action → Remit evaluates policy/authority/budgets → returns allow or deny → records the decision. A heartbeat updates last-seen only; it creates no decision and spends no budget.
          </p>
        </Panel>

        <Panel className="p-5">
          <SectionHeader title="Enforcement boundary (honest)" description="What Remit can and cannot guarantee." />
          <div className="mt-4 space-y-3">
            <Boundary ok title="Actions routed through the guard/gateway" body="Evaluated and allow/denied deterministically, then recorded. The SDK enforces the deny by stopping the action." />
            <Boundary ok title="Manual checks (test console)" body="Produces a real recorded decision for testing — but does not control a running agent." />
            <Boundary title="Agents that never call the gateway" body="Not visible and not enforceable. Automatic monitoring requires the SDK/middleware in the agent runtime." />
            <Boundary title="Real financial execution / provider-side control" body="Remit records authority and decisions; it does not move money or control a model provider's internals." />
          </div>
        </Panel>
      </div>

      <Panel className="overflow-hidden">
        <div className="p-5">
          <SectionHeader title="Connection sources" description="Available means usable now. Not implemented means the UI will never pretend it's connected." />
        </div>
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th className={thClass}>Source</th>
                <th className={thClass}>Category</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Detail</th>
              </tr>
            </thead>
            <tbody>
              {SOURCES.map((source) => {
                const Icon = source.icon;
                return (
                  <tr key={source.key}>
                    <td className={tdClass}>
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]">
                          <Icon className="h-3.5 w-3.5 text-slate-400" />
                        </span>
                        <div>
                          <p className="text-[12px] text-slate-200">{source.name}</p>
                          <p className="mt-0.5 text-[10.5px] text-slate-600">{source.description}</p>
                        </div>
                      </div>
                    </td>
                    <td className={tdClass}><span className="text-[11px] text-slate-400">{source.category}</span></td>
                    <td className={tdClass}><Badge tone={SOURCE_TONE[source.status]}>{source.status === "available" ? "Available" : "Not implemented"}</Badge></td>
                    <td className={tdClass}><span className="line-clamp-2 max-w-md text-[11px] text-slate-500">{source.detail}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {lastSignal === null ? (
        <Panel className="p-5">
          <EmptyState
            icon={Plug}
            title="No agent is being monitored yet"
            description="Register an agent, grant authority, issue a key, then add the guard SDK. Once the first action or heartbeat arrives, monitoring starts showing real signals."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link href="/agents/new" className="btn btn-primary">Register agent</Link>
                <Link href="/settings" className="btn btn-secondary">Issue key</Link>
              </div>
            }
            compact
          />
        </Panel>
      ) : null}
    </div>
  );
}

function Boundary({ ok = false, title, body }: { ok?: boolean; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
      {ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-200" /> : <CircleSlash className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />}
      <div>
        <p className="text-[11.5px] font-medium text-slate-300">{title}</p>
        <p className="mt-0.5 text-[10.5px] leading-4 text-slate-600">{body}</p>
      </div>
    </div>
  );
}

function MonitorItem({ ok = false, title, body }: { ok?: boolean; title: string; body: string }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
      <p className="flex items-center gap-2 text-[11.5px] font-medium text-slate-200">
        {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200" /> : <CircleSlash className="h-3.5 w-3.5 text-slate-500" />}
        {title}
      </p>
      <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">{body}</p>
    </div>
  );
}
