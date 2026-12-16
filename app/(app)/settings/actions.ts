"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clearDemoWorkspace, seedDemoWorkspace } from "@/lib/app/demo";
import { readString, UUID_PATTERN, type FormState } from "@/lib/app/form-state";

function revalidateWorkspace(): void {
  revalidatePath("/", "layout");
}

const renameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the workspace a name of at least 2 characters.")
    .max(80, "Keep the workspace name under 80 characters."),
});

export async function renameWorkspace(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can rename the workspace." };

  const parsed = renameSchema.safeParse({ name: readString(formData, "name") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the workspace name." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("workspaces")
    .update({ name: parsed.data.name })
    .eq("id", context.workspace.id);

  if (error) return { error: "Could not rename the workspace. Please try again." };

  revalidateWorkspace();
  return { message: "Workspace renamed." };
}

const keySchema = z.object({
  agentId: z.string().regex(UUID_PATTERN, "Choose an agent for this key."),
  name: z
    .string()
    .trim()
    .min(2, "Give the key a label so you can recognise it later.")
    .max(60, "Keep the key label under 60 characters."),
});

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function createApiKey(_prev: FormState, formData: FormData): Promise<FormState> {
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can issue agent keys." };

  const parsed = keySchema.safeParse({
    agentId: readString(formData, "agentId"),
    name: readString(formData, "name"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the key details." };

  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("agents")
    .select("id, display_name, status")
    .eq("workspace_id", context.workspace.id)
    .eq("id", parsed.data.agentId)
    .maybeSingle();
  if (!agent) return { error: "That agent does not exist in this workspace." };
  if ((agent as { status: string }).status === "revoked") {
    return { error: "This agent is revoked. Reactivate it before issuing a key." };
  }

  const secret = `create_${randomBytes(24).toString("base64url")}`;
  const keyPrefix = secret.slice(0, 13);
  const { data, error } = await supabase
    .from("api_keys")
    .insert({
      workspace_id: context.workspace.id,
      agent_id: parsed.data.agentId,
      name: parsed.data.name,
      key_prefix: keyPrefix,
      key_hash: hashKey(secret),
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: "Could not issue the key. Please try again." };
  }

  revalidateWorkspace();
  return {
    message: `Key issued for ${(agent as { display_name: string }).display_name}. Copy it now — it will not be shown again.`,
    secret,
    createdId: (data as { id: string }).id,
  };
}

export async function revokeApiKey(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) return;

  const keyId = readString(formData, "keyId");
  if (!UUID_PATTERN.test(keyId)) return;

  const supabase = await createClient();
  await supabase
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", context.workspace.id)
    .eq("id", keyId)
    .is("revoked_at", null);

  revalidateWorkspace();
}

export async function seedDemo(_prev: FormState, _formData: FormData): Promise<FormState> {
  void _prev;
  void _formData;
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can seed demo data." };

  const admin = createAdminClient();
  const result = await seedDemoWorkspace(admin, context.workspace.id, context.user.id);
  if (result.error) return { error: result.error };

  revalidateWorkspace();
  return { message: result.message };
}

export async function clearDemo(_prev: FormState, _formData: FormData): Promise<FormState> {
  void _prev;
  void _formData;
  const context = await getWorkspaceContext();
  if (!context) return { error: "Your session expired. Sign in again." };
  if (!context.isAdmin) return { error: "Only workspace owners and admins can clear demo data." };

  const admin = createAdminClient();
  const result = await clearDemoWorkspace(admin, context.workspace.id);
  if (result.error) return { error: result.error };

  revalidateWorkspace();
  return { message: result.message };
}
