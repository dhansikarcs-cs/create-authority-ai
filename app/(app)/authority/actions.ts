"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { readString, UUID_PATTERN, type FormState } from "@/lib/app/form-state";

const listItem = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, "Use lowercase letters, numbers, hyphens or underscores.");

function parseList(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[\n,]/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 50);
}

const optionalAmount = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value)))
  .refine((value) => value === null || (Number.isFinite(value) && value >= 0), "Must be a non-negative number.");

const policyFieldsSchema = z.object({
  name: z.string().trim().min(3, "Give this authority a descriptive name.").max(160),
  allowedActions: z.array(listItem).min(1, "Add at least one allowed action."),
  allowedResources: z.array(listItem).min(1, "Add at least one allowed resource."),
  maxAmount: optionalAmount,
  budgetAmount: optionalAmount,
  maxTokens: optionalAmount,
  maxComputeSeconds: optionalAmount,
  maxToolCalls: optionalAmount,
  expiresAt: z.string().trim().min(1, "Choose an expiry."),
});

type PolicyFields = z.infer<typeof policyFieldsSchema>;

function readPolicyFields(formData: FormData) {
  return policyFieldsSchema.safeParse({
    name: readString(formData, "name"),
    allowedActions: parseList(readString(formData, "allowedActions")),
    allowedResources: parseList(readString(formData, "allowedResources")),
    maxAmount: readString(formData, "maxAmount"),
    budgetAmount: readString(formData, "budgetAmount"),
    maxTokens: readString(formData, "maxTokens"),
    maxComputeSeconds: readString(formData, "maxComputeSeconds"),
    maxToolCalls: readString(formData, "maxToolCalls"),
    expiresAt: readString(formData, "expiresAt"),
  });
}

function expiryFromInput(value: string): { iso: string } | { error: string } {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return { error: "The expiry could not be understood. Use the date picker." };
  if (time <= Date.now()) return { error: "The expiry must be in the future." };
  return { iso: new Date(time).toISOString() };
}

function versionPayload(fields: PolicyFields, iso: string) {
  return {
    allowed_actions: fields.allowedActions,
    allowed_resources: fields.allowedResources,
    max_amount: fields.maxAmount,
    budget_amount: fields.budgetAmount,
    max_tokens: fields.maxTokens === null ? null : Math.trunc(fields.maxTokens),
    max_compute_seconds: fields.maxComputeSeconds,
    max_tool_calls: fields.maxToolCalls === null ? null : Math.trunc(fields.maxToolCalls),
    expires_at: iso,
  };
}

export async function createPolicy(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can grant authority." };

  const agentId = readString(formData, "agentId");
  if (!UUID_PATTERN.test(agentId)) return { error: "Choose the agent this authority is granted to." };

  const parsed = readPolicyFields(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the authority details." };
  const expiry = expiryFromInput(parsed.data.expiresAt);
  if ("error" in expiry) return { error: expiry.error };

  const supabase = await createClient();
  const { data: agent, error: agentError } = await supabase
    .from("agents")
    .select("id, external_id")
    .eq("workspace_id", context.workspace.id)
    .eq("id", agentId)
    .maybeSingle();
  if (agentError || !agent) return { error: "That agent does not exist in this workspace." };

  const { data: existing } = await supabase
    .from("authority_policies")
    .select("id")
    .eq("workspace_id", context.workspace.id)
    .eq("agent_id", agentId)
    .is("revoked_at", null)
    .maybeSingle();
  if (existing) {
    return { error: "This agent already has a live authority policy. Amend or revoke it instead of granting a second one." };
  }

  const payload = versionPayload(parsed.data, expiry.iso);
  const { data: policy, error } = await supabase
    .from("authority_policies")
    .insert({
      workspace_id: context.workspace.id,
      agent_id: agentId,
      principal_user_id: context.user.id,
      name: parsed.data.name,
      ...payload,
      current_version: 1,
    })
    .select("id")
    .single();

  if (error || !policy) {
    return { error: "Could not grant authority. Please try again." };
  }

  const { error: versionError } = await supabase.from("authority_policy_versions").insert({
    policy_id: policy.id,
    workspace_id: context.workspace.id,
    version: 1,
    ...payload,
    change_reason: "Initial grant",
    created_by: context.user.id,
  });

  if (versionError) {
    await supabase.from("authority_policies").delete().eq("id", policy.id).eq("workspace_id", context.workspace.id);
    return { error: "Could not record the policy version, so the grant was rolled back." };
  }

  revalidatePath("/authority");
  revalidatePath("/agents");
  revalidatePath(`/agents/${agentId}`);
  revalidatePath("/overview");
  redirect(`/authority/${policy.id}`);
}

export async function amendPolicy(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can amend authority." };

  const policyId = readString(formData, "policyId");
  if (!UUID_PATTERN.test(policyId)) return { error: "Invalid policy." };

  const parsed = readPolicyFields(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the authority details." };
  const expiry = expiryFromInput(parsed.data.expiresAt);
  if ("error" in expiry) return { error: expiry.error };

  const supabase = await createClient();
  const { data: current, error: loadError } = await supabase
    .from("authority_policies")
    .select("id, agent_id, current_version, revoked_at")
    .eq("workspace_id", context.workspace.id)
    .eq("id", policyId)
    .maybeSingle();

  if (loadError || !current) return { error: "That authority no longer exists." };
  if (current.revoked_at) return { error: "This authority has been revoked and cannot be amended." };

  const nextVersion = Number(current.current_version) + 1;
  const payload = versionPayload(parsed.data, expiry.iso);

  const { error } = await supabase
    .from("authority_policies")
    .update({
      name: parsed.data.name,
      ...payload,
      current_version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", context.workspace.id)
    .eq("id", policyId)
    .eq("current_version", current.current_version);

  if (error) {
    return { error: "Could not amend authority. Reload the page and try again." };
  }

  const { error: versionError } = await supabase.from("authority_policy_versions").insert({
    policy_id: policyId,
    workspace_id: context.workspace.id,
    version: nextVersion,
    ...payload,
    change_reason: readString(formData, "changeReason") || `Amended to version ${nextVersion}`,
    created_by: context.user.id,
  });

  if (versionError) {
    return {
      error: `Version ${nextVersion} was applied to the live policy but its history row could not be written. Re-apply the amendment to restore lineage.`,
    };
  }

  revalidatePath("/authority");
  revalidatePath(`/authority/${policyId}`);
  revalidatePath(`/agents/${current.agent_id}`);
  redirect(`/authority/${policyId}`);
}

export async function revokePolicy(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/authority");

  const policyId = readString(formData, "policyId");
  if (!UUID_PATTERN.test(policyId)) return;

  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data: policy } = await supabase
    .from("authority_policies")
    .select("id, agent_id, current_version")
    .eq("workspace_id", context.workspace.id)
    .eq("id", policyId)
    .maybeSingle();

  if (!policy) return;

  await supabase
    .from("authority_policies")
    .update({ revoked_at: now, updated_at: now })
    .eq("workspace_id", context.workspace.id)
    .eq("id", policyId)
    .is("revoked_at", null);

  await supabase
    .from("authority_policy_versions")
    .update({ revoked_at: now })
    .eq("policy_id", policyId)
    .eq("version", policy.current_version);

  // A revoked grant must stop delegated work that relied on it.
  await supabase
    .from("agent_delegations")
    .update({ revoked_at: now })
    .eq("workspace_id", context.workspace.id)
    .eq("parent_policy_id", policyId)
    .is("revoked_at", null);

  revalidatePath("/authority");
  revalidatePath(`/authority/${policyId}`);
  revalidatePath(`/agents/${policy.agent_id}`);
  revalidatePath("/delegation");
  revalidatePath("/overview");
}
