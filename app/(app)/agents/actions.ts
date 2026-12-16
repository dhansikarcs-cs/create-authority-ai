"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { readString, UUID_PATTERN, type FormState } from "@/lib/app/form-state";

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

const createAgentSchema = z.object({
  displayName: z.string().min(2, "Give the agent a display name.").max(120),
  externalId: z
    .string()
    .max(48)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, numbers and hyphens (e.g. invoice-agent)."),
  description: z.string().max(500).optional(),
});

export async function createAgent(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can register agents." };

  const parsed = createAgentSchema.safeParse({
    displayName: readString(formData, "displayName"),
    externalId: slugify(readString(formData, "externalId")),
    description: readString(formData, "description"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the agent details." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agents")
    .insert({
      workspace_id: context.workspace.id,
      display_name: parsed.data.displayName,
      external_id: parsed.data.externalId,
      description: parsed.data.description || null,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: `An agent with the id "${parsed.data.externalId}" already exists.` };
    }
    return { error: "Could not register the agent. Please try again." };
  }

  revalidatePath("/agents");
  revalidatePath("/overview");
  redirect(`/agents/${data.id}`);
}

const statusValues = ["active", "paused", "revoked"] as const;

export async function setAgentStatus(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/agents");

  const agentId = readString(formData, "agentId");
  const status = readString(formData, "status");
  if (!UUID_PATTERN.test(agentId)) return;
  if (!statusValues.includes(status as (typeof statusValues)[number])) return;

  const supabase = await createClient();
  await supabase
    .from("agents")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("workspace_id", context.workspace.id)
    .eq("id", agentId);

  revalidatePath("/agents");
  revalidatePath(`/agents/${agentId}`);
  revalidatePath("/overview");
}

export async function saveAgentPreferences(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/agents");

  const agentId = readString(formData, "agentId");
  if (!UUID_PATTERN.test(agentId)) return;

  const rawAmount = readString(formData, "maxAutoAmount");
  const amount = rawAmount === "" ? null : Number(rawAmount);
  const maxAutoAmount =
    amount !== null && Number.isFinite(amount) && amount >= 0 ? amount : null;

  const preferences = {
    requireApprovalForComplex: formData.get("requireApprovalForComplex") === "on",
    notifyOnSimple: formData.get("notifyOnSimple") === "on",
    maxAutoAmount,
  };

  const supabase = await createClient();
  await supabase
    .from("agents")
    .update({ preferences, updated_at: new Date().toISOString() })
    .eq("workspace_id", context.workspace.id)
    .eq("id", agentId);

  revalidatePath(`/agents/${agentId}`);
  revalidatePath("/agents");
  revalidatePath("/overview");
}
