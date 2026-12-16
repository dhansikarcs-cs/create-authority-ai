"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { readString, UUID_PATTERN, type FormState } from "@/lib/app/form-state";

function readMulti(formData: FormData, key: string): string[] {
  return Array.from(
    new Set(
      formData
        .getAll(key)
        .map((value) => String(value).trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 50);
}

const optionalNumber = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value)))
  .refine((value) => value === null || (Number.isFinite(value) && value >= 0), "Must be a non-negative number.");

const delegationSchema = z.object({
  parentAgentId: z.string().regex(UUID_PATTERN, "Choose the delegating agent."),
  childAgentId: z.string().regex(UUID_PATTERN, "Choose the receiving agent."),
  delegatedActions: z.array(z.string().min(1)).min(1, "Choose at least one delegated action."),
  allowedResources: z.array(z.string().min(1)).min(1, "Choose at least one delegated resource."),
  maxAmount: optionalNumber,
  expiresAt: z.string().trim(),
});

export async function createDelegation(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can delegate authority." };

  const parsed = delegationSchema.safeParse({
    parentAgentId: readString(formData, "parentAgentId"),
    childAgentId: readString(formData, "childAgentId"),
    delegatedActions: readMulti(formData, "delegatedActions"),
    allowedResources: readMulti(formData, "allowedResources"),
    maxAmount: readString(formData, "maxAmount"),
    expiresAt: readString(formData, "expiresAt"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the delegation details." };

  const data = parsed.data;
  if (data.parentAgentId === data.childAgentId) return { error: "An agent cannot delegate authority to itself." };

  const supabase = await createClient();

  const { data: parentPolicy } = await supabase
    .from("authority_policies")
    .select("id, agent_id, allowed_actions, allowed_resources, max_amount, expires_at, revoked_at")
    .eq("workspace_id", context.workspace.id)
    .eq("agent_id", data.parentAgentId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!parentPolicy) {
    return { error: "The delegating agent has no live authority policy, so it cannot delegate anything." };
  }
  if (Date.parse(parentPolicy.expires_at) <= Date.now()) {
    return { error: "The delegating agent's authority has expired." };
  }

  const parentActions: string[] = parentPolicy.allowed_actions ?? [];
  const parentResources: string[] = parentPolicy.allowed_resources ?? [];
  const outsideActions = data.delegatedActions.filter((action) => !parentActions.includes(action));
  if (outsideActions.length > 0) {
    return { error: `The parent does not hold these actions: ${outsideActions.join(", ")}. A child cannot exceed its parent.` };
  }
  const outsideResources = data.allowedResources.filter((resource) => !parentResources.includes(resource));
  if (outsideResources.length > 0) {
    return { error: `The parent does not hold these resources: ${outsideResources.join(", ")}. A child cannot exceed its parent.` };
  }

  if (data.maxAmount !== null && parentPolicy.max_amount !== null) {
    if (data.maxAmount > Number(parentPolicy.max_amount)) {
      return { error: "The delegated amount ceiling cannot exceed the parent's per-action ceiling." };
    }
  }

  let expiresAt: string | null = null;
  if (data.expiresAt) {
    const time = Date.parse(data.expiresAt);
    if (!Number.isFinite(time)) return { error: "The delegation expiry could not be understood." };
    if (time <= Date.now()) return { error: "The delegation expiry must be in the future." };
    if (time > Date.parse(parentPolicy.expires_at)) {
      return { error: "A delegation may not outlive the authority it inherits." };
    }
    expiresAt = new Date(time).toISOString();
  }

  const { data: existing } = await supabase
    .from("agent_delegations")
    .select("id")
    .eq("workspace_id", context.workspace.id)
    .eq("child_agent_id", data.childAgentId)
    .is("revoked_at", null)
    .maybeSingle();
  if (existing) {
    return { error: "That agent already inherits authority from another parent. Revoke the existing delegation first." };
  }

  const { error } = await supabase.from("agent_delegations").insert({
    workspace_id: context.workspace.id,
    parent_agent_id: data.parentAgentId,
    child_agent_id: data.childAgentId,
    parent_policy_id: parentPolicy.id,
    delegated_actions: data.delegatedActions,
    allowed_resources: data.allowedResources,
    max_amount: data.maxAmount,
    expires_at: expiresAt,
  });

  if (error) return { error: "Could not create the delegation. Please try again." };

  revalidatePath("/delegation");
  revalidatePath(`/agents/${data.parentAgentId}`);
  revalidatePath(`/agents/${data.childAgentId}`);
  revalidatePath("/authority");
  revalidatePath("/overview");
  redirect("/delegation");
}

export async function revokeDelegation(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/delegation");

  const delegationId = readString(formData, "delegationId");
  if (!UUID_PATTERN.test(delegationId)) return;

  const supabase = await createClient();
  const { data } = await supabase
    .from("agent_delegations")
    .select("id, parent_agent_id, child_agent_id")
    .eq("workspace_id", context.workspace.id)
    .eq("id", delegationId)
    .maybeSingle();
  if (!data) return;

  await supabase
    .from("agent_delegations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", context.workspace.id)
    .eq("id", delegationId)
    .is("revoked_at", null);

  revalidatePath("/delegation");
  revalidatePath(`/agents/${data.parent_agent_id}`);
  revalidatePath(`/agents/${data.child_agent_id}`);
  revalidatePath("/overview");
}
