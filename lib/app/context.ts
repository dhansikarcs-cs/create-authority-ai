import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "admin" | "member" | "viewer";

export interface WorkspaceContext {
  user: { id: string; email: string | null };
  workspace: { id: string; name: string };
  role: Role;
  isAdmin: boolean;
}

type MembershipRow = {
  role: Role;
  workspace_id: string;
  workspaces: { id: string; name: string } | { id: string; name: string }[] | null;
};

function firstWorkspace(row: MembershipRow): { id: string; name: string } | null {
  const ws = row.workspaces;
  if (!ws) return null;
  const value = Array.isArray(ws) ? ws[0] : ws;
  return value ?? null;
}

/**
 * The authenticated workspace for this request. Cached per request so the
 * layout and the page do not repeat the same queries.
 */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("workspace_members")
    .select("role, workspace_id, workspaces ( id, name )")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const membership = (data as MembershipRow | null) ?? null;
  const workspace = membership ? firstWorkspace(membership) : null;
  if (!membership || !workspace) return null;

  return {
    user: { id: user.id, email: user.email ?? null },
    workspace,
    role: membership.role,
    isAdmin: membership.role === "owner" || membership.role === "admin",
  };
});

export async function requireWorkspace(): Promise<WorkspaceContext> {
  const context = await getWorkspaceContext();
  if (!context) redirect("/login");
  return context;
}
