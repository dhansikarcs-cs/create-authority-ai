import { redirect } from "next/navigation";
import { AppChrome } from "@/components/app-chrome";
import { getWorkspaceContext } from "@/lib/app/context";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const context = await getWorkspaceContext();
  if (!context) redirect("/login");

  const supabase = await createClient();
  const demoProbe = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", context.workspace.id)
    .eq("is_demo", true);

  // A missing usage_events table means migration 0002 has not been applied yet.
  const schemaReady = !demoProbe.error;

  return (
    <AppChrome
      workspaceName={context.workspace.name}
      role={context.role}
      email={context.user.email}
      hasDemo={schemaReady && (demoProbe.count ?? 0) > 0}
      schemaReady={schemaReady}
    >
      {children}
    </AppChrome>
  );
}
