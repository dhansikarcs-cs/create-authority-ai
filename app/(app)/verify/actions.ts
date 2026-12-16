"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAuthority } from "@/lib/authority/loader";
import { verifyAuthority } from "@/lib/authority/engine";
import type { AuthorityUsage, VerificationResult } from "@/lib/authority/types";
import { readString, UUID_PATTERN } from "@/lib/app/form-state";

export interface VerifyState {
  error?: string;
  result?: VerificationResult;
  context?: {
    agentRowId: string;
    agentId: string;
    agentName: string;
    policyName: string;
    policyVersion: number;
    expiresAt: string | null;
    chain: { name: string; version: number; scope: string }[];
    usage: AuthorityUsage;
    request: {
      action: string;
      resource: string;
      amount: number | null;
      tokens: number | null;
      computeSeconds: number | null;
      toolCalls: number | null;
    };
    /** True when usage was actually loaded from telemetry. */
    usageObserved: boolean;
  };
}

const numberInput = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value)))
  .refine((value) => value === null || (Number.isFinite(value) && value >= 0), "Must be a non-negative number.");

const verifySchema = z.object({
  agentId: z.string().regex(UUID_PATTERN, "Choose an agent."),
  action: z
    .string()
    .trim()
    .min(1, "Enter the action your agent is attempting.")
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/, "Actions use lowercase letters, numbers, hyphens or underscores."),
  resource: z.string().trim().min(1, "Enter the resource being accessed.").max(100),
  amount: numberInput,
  tokens: numberInput,
  computeSeconds: numberInput,
  toolCalls: numberInput,
});

export async function verifyAgentAction(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };

  const parsed = verifySchema.safeParse({
    agentId: readString(formData, "agentId"),
    action: readString(formData, "action").toLowerCase(),
    resource: readString(formData, "resource"),
    amount: readString(formData, "amount"),
    tokens: readString(formData, "tokens"),
    computeSeconds: readString(formData, "computeSeconds"),
    toolCalls: readString(formData, "toolCalls"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the request details." };
  }

  const supabase = await createClient();
  const authority = await loadAuthority(supabase, context.workspace.id, parsed.data.agentId);
  if (!authority) return { error: "That agent does not exist in this workspace." };

  const response: VerifyState["context"] = {
    agentRowId: authority.agent.id,
    agentId: authority.agent.externalId,
    agentName: authority.agent.displayName,
    policyName: authority.policy?.name ?? "No live authority",
    policyVersion: authority.policyVersion,
    expiresAt: authority.policy?.expiresAt ?? null,
    chain: [
      ...(authority.policy
        ? [
            {
              name: authority.policy.name,
              version: authority.policy.version,
              scope: `${authority.policy.allowedActions.length} actions · ${authority.policy.allowedResources.length} resources`,
            },
          ]
        : []),
      ...authority.ancestors.map((ancestor) => ({
        name: ancestor.name,
        version: ancestor.version,
        scope: `${ancestor.allowedActions.length} actions · ${ancestor.allowedResources.length} resources`,
      })),
    ],
    usage: authority.usage,
    request: {
      action: parsed.data.action,
      resource: parsed.data.resource,
      amount: parsed.data.amount,
      tokens: parsed.data.tokens,
      computeSeconds: parsed.data.computeSeconds,
      toolCalls: parsed.data.toolCalls,
    },
    usageObserved: true,
  };

  let result: VerificationResult;

  if (!authority.policy) {
    result = {
      allowed: false,
      code: "NO_ACTIVE_AUTHORITY",
      reason: authority.chainNote ?? "This agent has no live human-granted authority.",
      policyId: "none",
      policyVersion: 0,
      checkedAt: new Date().toISOString(),
    };
  } else {
    result = verifyAuthority(
      {
        agentId: authority.agent.externalId,
        action: parsed.data.action,
        resource: parsed.data.resource,
        amount: parsed.data.amount ?? undefined,
        tokens: parsed.data.tokens ?? undefined,
        computeSeconds: parsed.data.computeSeconds ?? undefined,
        toolCalls: parsed.data.toolCalls ?? undefined,
      },
      authority.policy,
      {
        agent: { status: authority.agent.status },
        ancestors: authority.ancestors,
        usage: authority.usage,
        ancestorUsage: authority.ancestorUsage,
      },
    );
  }

  // Decisions are written server-side only (no client insert policy exists).
  const admin = createAdminClient();
  const { error: writeError } = await admin.from("authority_decisions").insert({
    workspace_id: context.workspace.id,
    agent_id: authority.agent.id,
    policy_id: authority.policyRowId,
    policy_version: result.policyVersion,
    action: parsed.data.action,
    resource: parsed.data.resource,
    amount: parsed.data.amount,
    allowed: result.allowed,
    decision_code: result.code,
    reason: result.reason,
    request_payload: {
      request: parsed.data,
      usage: authority.usage,
      ancestorUsage: authority.ancestorUsage,
      chain: response.chain,
      source: "verify_console",
    },
  });

  if (writeError) {
    return {
      error:
        "The decision was evaluated but could not be written to the audit trail, so it is not being treated as evidence. Check the database schema and retry.",
      result,
      context: response,
    };
  }

  revalidatePath("/overview");
  revalidatePath("/audit");
  revalidatePath(`/agents/${authority.agent.id}`);

  return { result, context: response };
}
