"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";
import { readString, UUID_PATTERN } from "@/lib/app/form-state";

const STATUSES = ["open", "acknowledged", "resolved"] as const;
const APPROVAL = ["approved", "denied"] as const;

export async function setAlertStatus(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/alerts");

  const alertId = readString(formData, "alertId");
  const status = readString(formData, "status");
  if (!UUID_PATTERN.test(alertId)) return;
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) return;

  const supabase = await createClient();
  const now = new Date().toISOString();

  const patch: Record<string, string | null> = { status };
  if (status === "acknowledged") {
    patch.acknowledged_at = now;
    patch.acknowledged_by = context.user.id;
  }
  if (status === "resolved") {
    patch.resolved_at = now;
    patch.resolved_by = context.user.id;
    patch.acknowledged_at = now;
    patch.acknowledged_by = context.user.id;
  }
  if (status === "open") {
    patch.acknowledged_at = null;
    patch.acknowledged_by = null;
    patch.resolved_at = null;
    patch.resolved_by = null;
  }

  await supabase
    .from("alerts")
    .update(patch)
    .eq("workspace_id", context.workspace.id)
    .eq("id", alertId);

  revalidatePath("/alerts");
  revalidatePath("/security");
  revalidatePath("/overview");
}

export async function resolveApprovalRequest(formData: FormData): Promise<void> {
  const context = await getWorkspaceContext();
  if (!context?.isAdmin) redirect("/alerts");

  const alertId = readString(formData, "alertId");
  const action = readString(formData, "approvalAction"); // approved | denied
  const agentId = readString(formData, "agentId");
  const actionName = readString(formData, "actionName");
  const resource = readString(formData, "resource");
  if (!UUID_PATTERN.test(alertId)) return;
  if (!APPROVAL.includes(action as (typeof APPROVAL)[number])) return;
  if (!agentId || !actionName || !resource) return;

  const supabase = await createClient();
  const now = new Date().toISOString();
  const status = action === "approved" ? "approved" : "denied";

  // Update matching pending approval request(s) (0003). Safe if table missing.
  await supabase
    .from("approval_requests")
    .update({ status, resolved_at: now, resolved_by: context.user.id, resolution_note: action === "approved" ? "Approved by operator" : "Denied by operator" })
    .eq("workspace_id", context.workspace.id)
    .eq("agent_id", agentId)
    .eq("action", actionName)
    .eq("resource", resource)
    .eq("status", "pending");

  // Also update the alert.
  await supabase
    .from("alerts")
    .update({
      status: action === "approved" ? "acknowledged" : "resolved",
      acknowledged_at: now,
      acknowledged_by: context.user.id,
      resolved_at: action === "denied" ? now : null,
      resolved_by: action === "denied" ? context.user.id : null,
    })
    .eq("workspace_id", context.workspace.id)
    .eq("id", alertId);

  revalidatePath("/alerts");
  revalidatePath("/overview");
  revalidatePath("/agents");
}
