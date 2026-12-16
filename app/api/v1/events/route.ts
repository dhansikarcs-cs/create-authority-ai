import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAuthority } from "@/lib/authority/loader";
import { verifyAuthority } from "@/lib/authority/engine";
import type { VerificationResult } from "@/lib/authority/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIGRATION_HINT =
  "Resource telemetry is not available because migration 0002 has not been applied to this database.";

const nonNegative = z.number().finite().nonnegative();

const eventSchema = z
  .object({
    event_type: z.enum(["token_usage", "compute_usage", "financial", "tool_call", "data_access"]),
    source: z.enum(["observed", "estimated", "simulated"]).default("observed"),
    /** Optional cross-check; the key's bound agent is authoritative. */
    agent: z.string().trim().min(1).max(48).optional(),
    action: z
      .string()
      .trim()
      .min(1, "action is required")
      .max(64, "action must be 64 characters or fewer")
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]*$/, "action contains unsupported characters")
      .transform((value) => value.toLowerCase()),
    resource: z.string().trim().min(1, "resource is required").max(120),
    amount: nonNegative.optional(),
    provider: z.string().trim().max(80).optional(),
    model: z.string().trim().max(120).optional(),
    input_tokens: nonNegative.optional(),
    output_tokens: nonNegative.optional(),
    compute_seconds: nonNegative.optional(),
    cpu_seconds: nonNegative.optional(),
    gpu_seconds: nonNegative.optional(),
    memory_mb: nonNegative.optional(),
    tool_name: z.string().trim().max(120).optional(),
    api_endpoint: z.string().trim().max(300).optional(),
    data_resource: z.string().trim().max(200).optional(),
    data_operation: z.string().trim().max(40).optional(),
    currency: z.string().trim().length(3).toUpperCase().optional(),
    request_id: z.string().trim().max(80).optional(),
    task_id: z.string().trim().max(100).optional(),
  })
  .superRefine((value, ctx) => {
    const require = (condition: boolean, path: string, message: string) => {
      if (!condition) ctx.addIssue({ code: "custom", path: [path], message });
    };
    if (value.event_type === "token_usage") {
      require(
        value.input_tokens !== undefined || value.output_tokens !== undefined,
        "input_tokens",
        "token_usage requires input_tokens and/or output_tokens",
      );
    }
    if (value.event_type === "compute_usage") {
      require(
        value.compute_seconds !== undefined || value.cpu_seconds !== undefined || value.gpu_seconds !== undefined,
        "compute_seconds",
        "compute_usage requires compute_seconds, cpu_seconds or gpu_seconds",
      );
    }
    if (value.event_type === "financial") {
      require(value.amount !== undefined, "amount", "financial events require an amount");
    }
    if (value.event_type === "tool_call") {
      require(Boolean(value.tool_name), "tool_name", "tool_call events require tool_name");
    }
    if (value.event_type === "data_access") {
      require(Boolean(value.data_resource), "data_resource", "data_access events require data_resource");
      require(Boolean(value.data_operation), "data_operation", "data_access events require data_operation");
    }
  });

type ParsedEvent = z.infer<typeof eventSchema>;

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  // Older key prefixes stay valid so previously issued keys keep working.
  return token && ["remit_", "vigil_", "create_"].some((prefix) => token.startsWith(prefix)) ? token : null;
}

function deny(
  status: number,
  code: string,
  error: string,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json(
    { allowed: false, code, error, ...extra },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function isMissingSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    /does not exist|schema cache|column .* does not exist/i.test(error.message ?? "")
  );
}

function consumptionOf(event: ParsedEvent) {
  const tokens = Number(event.input_tokens ?? 0) + Number(event.output_tokens ?? 0);
  const computeSeconds =
    Number(event.compute_seconds ?? 0) + Number(event.cpu_seconds ?? 0) + Number(event.gpu_seconds ?? 0);
  return { tokens, computeSeconds };
}

function alertCategory(code: string): "authority" | "resource" | "security" {
  if (/BUDGET|AMOUNT/.test(code)) return "resource";
  if (/INACTIVE|REVOK/.test(code)) return "security";
  return "authority";
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = bearerToken(request);
  if (!token) {
    return deny(401, "UNAUTHENTICATED", "Provide an agent key as `Authorization: Bearer remit_...`.");
  }

  const admin = createAdminClient();

  // ---- Authenticate the key (hash only) ----------------------------------
  const keyLookup = await admin
    .from("api_keys")
    .select("id, workspace_id, agent_id, revoked_at")
    .eq("key_hash", digest(token))
    .maybeSingle();

  if (keyLookup.error) {
    console.error("gateway key lookup failed", keyLookup.error.message);
    return deny(503, "AUTH_UNAVAILABLE", "The gateway could not verify the key right now. Try again.");
  }
  const keyRow = keyLookup.data as
    | { id: string; workspace_id: string; agent_id: string; revoked_at: string | null }
    | null;
  if (!keyRow || keyRow.revoked_at) {
    return deny(401, "UNAUTHENTICATED", "That key is unknown or has been revoked.");
  }

  const agentLookup = await admin
    .from("agents")
    .select("id, external_id, display_name, status, is_demo, preferences")
    .eq("workspace_id", keyRow.workspace_id)
    .eq("id", keyRow.agent_id)
    .maybeSingle();
  if (agentLookup.error) {
    return deny(503, "AUTH_UNAVAILABLE", "The gateway could not resolve the agent right now. Try again.");
  }
  const agent = agentLookup.data as
    | {
        id: string;
        external_id: string;
        display_name: string;
        status: string;
        is_demo: boolean;
        preferences?: Record<string, unknown> | null;
      }
    | null;
  if (!agent) {
    return deny(401, "UNAUTHENTICATED", "The agent bound to this key no longer exists.");
  }

  // Preferences are untrusted JSON. Parse defensively; a bad profile is ignored.
  const rawPreferences = agent.preferences;
  const parsedPreferences =
    rawPreferences && typeof rawPreferences === "object" && !Array.isArray(rawPreferences)
      ? (rawPreferences as Record<string, unknown>)
      : null;
  const preferences = parsedPreferences
    ? {
        requireApprovalForComplex: parsedPreferences.requireApprovalForComplex === true,
        notifyOnSimple: parsedPreferences.notifyOnSimple === true,
        maxAutoAmount:
          typeof parsedPreferences.maxAutoAmount === "number" &&
          Number.isFinite(parsedPreferences.maxAutoAmount) &&
          parsedPreferences.maxAutoAmount >= 0
            ? parsedPreferences.maxAutoAmount
            : undefined,
      }
    : null;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return deny(400, "INVALID_JSON", "The request body must be valid JSON.");
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return deny(400, "INVALID_EVENT", issue?.message ?? "The event does not match the gateway schema.", {
      field: issue?.path?.join(".") ?? null,
    });
  }
  const event = parsed.data;

  if (event.agent && event.agent !== agent.external_id) {
    return deny(400, "AGENT_MISMATCH", "The event names a different agent than the key is bound to.", {
      agent: agent.external_id,
    });
  }

  // ---- Deterministic evaluation from trusted storage ----------------------
  const authority = await loadAuthority(admin, keyRow.workspace_id, keyRow.agent_id);
  if (!authority) {
    return deny(401, "UNAUTHENTICATED", "The agent bound to this key no longer exists.");
  }

  const { tokens, computeSeconds } = consumptionOf(event);
  const checkedAt = new Date().toISOString();

  let result: VerificationResult;
  if (!authority.policy) {
    result = {
      allowed: false,
      code: "NO_ACTIVE_AUTHORITY",
      reason: authority.chainNote ?? "This agent has no live human-granted authority.",
      policyId: "none",
      policyVersion: 0,
      checkedAt,
    };
  } else {
    result = verifyAuthority(
      {
        agentId: agent.external_id,
        action: event.action,
        resource: event.resource,
        amount: event.amount,
        tokens: event.event_type === "token_usage" ? tokens : undefined,
        computeSeconds: event.event_type === "compute_usage" ? computeSeconds : undefined,
        toolCalls: event.event_type === "tool_call" ? 1 : undefined,
      },
      authority.policy,
      {
        agent: { status: agent.status as "active" | "paused" | "revoked" },
        ancestors: authority.ancestors,
        usage: authority.usage,
        ancestorUsage: authority.ancestorUsage,
        preferences,
      },
    );
  }

  // ---- Approval workflow (0003) -------------------------------------------
  // Complex/high-risk actions are blocked as APPROVAL_REQUIRED until a human approves.
  // If an approved request exists for this agent+action+resource, allow and record.
  let approvedRequestId: string | null = null;
  if (!result.allowed && result.code === "APPROVAL_REQUIRED") {
    const apr = await admin
      .from("approval_requests")
      .select("id")
      .eq("workspace_id", keyRow.workspace_id)
      .eq("agent_id", agent.id)
      .eq("action", event.action)
      .eq("resource", event.resource)
      .eq("status", "approved")
      .order("resolved_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!apr.error && apr.data?.id) {
      approvedRequestId = apr.data.id as string;
      result = {
        ...result,
        allowed: true,
        code: "AUTHORIZED",
        reason: `Human approval granted (${approvedRequestId.slice(0, 8)}). ${result.reason}`,
      };
    }
  }

  // ---- Evidence first: a decision that cannot be stored is not a decision --
  const decisionWrite = await admin
    .from("authority_decisions")
    .insert({
      workspace_id: keyRow.workspace_id,
      agent_id: agent.id,
      policy_id: authority.policyRowId,
      policy_version: result.policyVersion,
      request_id: event.request_id ?? null,
      action: event.action,
      resource: event.resource,
      amount: event.amount ?? null,
      allowed: result.allowed,
      decision_code: result.code,
      reason: result.reason,
      request_payload: {
        source: "gateway",
        event_type: event.event_type,
        source_label: event.source,
        provider: event.provider ?? null,
        model: event.model ?? null,
        tool_name: event.tool_name ?? null,
        data_resource: event.data_resource ?? null,
        data_operation: event.data_operation ?? null,
        tokens,
        computeSeconds,
        usage: authority.usage,
        ancestorUsage: authority.ancestorUsage,
        risk: result.risk ?? "simple",
        risk_reasons: result.riskReasons ?? [],
        preference_applied: result.preferenceApplied ?? false,
        preference_notes: result.preferenceNotes ?? [],
        approved_request_id: approvedRequestId,
      },
      is_demo: false,
    })
    .select("id")
    .single();

  if (decisionWrite.error) {
    if (isMissingSchema(decisionWrite.error)) return deny(503, "SCHEMA_UNAVAILABLE", MIGRATION_HINT);
    console.error("gateway decision write failed", decisionWrite.error.message);
    return deny(503, "EVIDENCE_WRITE_FAILED", "The decision could not be recorded, so no action is authorized.");
  }

  // ---- Telemetry ----------------------------------------------------------
  const eventWrite = await admin
    .from("usage_events")
    .insert({
      workspace_id: keyRow.workspace_id,
      agent_id: agent.id,
      policy_id: authority.policyRowId,
      policy_version: result.policyVersion,
      request_id: event.request_id ?? null,
      task_id: event.task_id ?? null,
      event_type: event.event_type,
      source: event.source,
      provider: event.provider ?? null,
      model: event.model ?? null,
      input_tokens: event.input_tokens ?? null,
      output_tokens: event.output_tokens ?? null,
      compute_seconds: event.compute_seconds ?? null,
      cpu_seconds: event.cpu_seconds ?? null,
      gpu_seconds: event.gpu_seconds ?? null,
      memory_mb: event.memory_mb ?? null,
      amount: event.amount ?? null,
      currency: event.currency ?? "USD",
      tool_name: event.tool_name ?? null,
      api_endpoint: event.api_endpoint ?? null,
      data_resource: event.data_resource ?? null,
      data_operation: event.data_operation ?? null,
      status: result.allowed ? "allowed" : "blocked",
      enforcement_code: result.allowed ? null : result.code,
      metadata: { gateway: true, agent: agent.external_id, action: event.action },
      is_demo: false,
    })
    .select("id")
    .single();

  if (eventWrite.error) {
    if (isMissingSchema(eventWrite.error)) return deny(503, "SCHEMA_UNAVAILABLE", MIGRATION_HINT);
    console.error("gateway usage write failed", eventWrite.error.message);
    return deny(503, "EVIDENCE_WRITE_FAILED", "Telemetry could not be recorded, so the action is not authorized.");
  }
  const eventId = (eventWrite.data as { id: string }).id;

  // ---- Alerting + response mode ------------------------------------------
  // STOP + ALERT: denied by authority/policy/budget => blocked, alert raised.
  // ALERT ONLY: allowed but complex/risky => action proceeds, human alerted for review.
  if (!result.allowed) {
    const alertWrite = await admin.from("alerts").insert({
      workspace_id: keyRow.workspace_id,
      agent_id: agent.id,
      policy_id: authority.policyRowId,
      source_event_id: eventId,
      severity: alertCategory(result.code) === "resource" ? "high" : "medium",
      category: alertCategory(result.code),
      title: `Blocked (stop + alert): ${event.action} by ${agent.display_name}`,
      description: result.reason,
      status: "open",
      metadata: {
        code: result.code,
        event_type: event.event_type,
        action: event.action,
        resource: event.resource,
        response_mode: "block_and_alert",
        demo: agent.is_demo,
      },
      is_demo: false,
    });
    if (alertWrite.error && !isMissingSchema(alertWrite.error)) {
      console.error("gateway alert write failed", alertWrite.error.message);
    }
  } else if (result.risk === "complex") {
    const alertWrite = await admin.from("alerts").insert({
      workspace_id: keyRow.workspace_id,
      agent_id: agent.id,
      policy_id: authority.policyRowId,
      source_event_id: eventId,
      severity: "medium",
      category: "authority",
      title: `Review (alert only): ${event.action} by ${agent.display_name}`,
      description: `Allowed but complex/risky action. ${result.reason}${result.riskReasons?.length ? ` Signals: ${result.riskReasons.join(", ")}.` : ""}`,
      status: "open",
      metadata: {
        code: result.code,
        event_type: event.event_type,
        action: event.action,
        resource: event.resource,
        response_mode: "alert_only",
        risk: result.risk,
        risk_reasons: result.riskReasons ?? [],
        demo: agent.is_demo,
      },
      is_demo: false,
    });
    if (alertWrite.error && !isMissingSchema(alertWrite.error)) {
      console.error("gateway review-alert write failed", alertWrite.error.message);
    }
  } else if (result.notify) {
    // Preference-only notification for a simple, in-scope action. The hard
    // checks already passed; this alert is informational, not a denial.
    const alertWrite = await admin.from("alerts").insert({
      workspace_id: keyRow.workspace_id,
      agent_id: agent.id,
      policy_id: authority.policyRowId,
      source_event_id: eventId,
      severity: "low",
      category: "authority",
      title: `Preference notice: ${event.action} by ${agent.display_name}`,
      description: `Allowed simple action. ${result.reason}`,
      status: "open",
      metadata: {
        code: result.code,
        event_type: event.event_type,
        action: event.action,
        resource: event.resource,
        response_mode: "alert_only",
        risk: result.risk,
        preference_applied: result.preferenceApplied ?? false,
        preference_notes: result.preferenceNotes ?? [],
        demo: agent.is_demo,
      },
      is_demo: false,
    });
    if (alertWrite.error && !isMissingSchema(alertWrite.error)) {
      console.error("gateway preference-notice write failed", alertWrite.error.message);
    }
  }

  // Create an approval request record for approval-required blocks (0003 schema).
  if (!result.allowed && result.code === "APPROVAL_REQUIRED") {
    // avoid duplicate pending request for same agent/action/resource
    const existing = await admin
      .from("approval_requests")
      .select("id")
      .eq("workspace_id", keyRow.workspace_id)
      .eq("agent_id", agent.id)
      .eq("action", event.action)
      .eq("resource", event.resource)
      .eq("status", "pending")
      .limit(1)
      .maybeSingle();
    if (!existing.error && !existing.data) {
      const aprWrite = await admin.from("approval_requests").insert({
        workspace_id: keyRow.workspace_id,
        agent_id: agent.id,
        policy_id: authority.policyRowId,
        action: event.action,
        resource: event.resource,
        amount: event.amount ?? null,
        reason: result.reason,
        risk_reasons: result.riskReasons ?? [],
        status: "pending",
      });
      if (aprWrite.error && !isMissingSchema(aprWrite.error)) {
        console.error("gateway approval request write failed", aprWrite.error.message);
      }
    }
  }

  // Best-effort activity marker; never affects the decision.
  const keyTouch = await admin.from("api_keys").update({ last_used_at: checkedAt }).eq("id", keyRow.id);
  if (keyTouch.error) console.error("gateway last_used_at update failed", keyTouch.error.message);

  const response = {
    allowed: result.allowed,
    code: result.code,
    reason: result.reason,
    risk: result.risk ?? "simple",
    risk_reasons: result.riskReasons ?? [],
    preference_applied: result.preferenceApplied ?? false,
    preference_notes: result.preferenceNotes ?? [],
    response_mode: !result.allowed ? (result.code === "APPROVAL_REQUIRED" ? "approval_required_block" : "block_and_alert") : result.risk === "complex" || result.notify ? "alert_only" : "allow",
    agent: { external_id: agent.external_id, display_name: agent.display_name },
    decision: {
      policy_id: result.policyId,
      policy_version: result.policyVersion,
      checked_at: result.checkedAt,
    },
    event: { id: eventId, event_type: event.event_type, source: event.source },
    usage: { tokens, compute_seconds: computeSeconds },
  };

  return NextResponse.json(response, {
    status: result.allowed ? 200 : 403,
    headers: { "cache-control": "no-store", "x-remit-decision": result.code },
  });
}
