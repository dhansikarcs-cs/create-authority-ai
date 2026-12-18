import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function bearerToken(request: NextRequest): string | null {
  const match = /^Bearer\s+(.+)$/i.exec((request.headers.get("authorization") ?? "").trim());
  const token = match?.[1]?.trim();
  return token && ["remit_", "vigil_", "create_"].some((prefix) => token.startsWith(prefix)) ? token : null;
}

/**
 * Liveness signal only. A heartbeat is not an action, so it does not create a
 * decision or consume a budget; it just updates the key's last-used timestamp,
 * which every monitoring view reads as the agent's most recent gateway contact.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = bearerToken(request);
  if (!token) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "Provide an agent key as `Authorization: Bearer remit_...`." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  const admin = createAdminClient();
  const keyLookup = await admin
    .from("api_keys")
    .select("id, workspace_id, agent_id, revoked_at")
    .eq("key_hash", digest(token))
    .maybeSingle();

  if (keyLookup.error) {
    return NextResponse.json(
      { ok: false, code: "AUTH_UNAVAILABLE", error: "The gateway could not verify the key right now." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
  const keyRow = keyLookup.data as
    | { id: string; workspace_id: string; agent_id: string; revoked_at: string | null }
    | null;
  if (!keyRow || keyRow.revoked_at) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "That key is unknown or has been revoked." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  const agentLookup = await admin
    .from("agents")
    .select("external_id, status")
    .eq("workspace_id", keyRow.workspace_id)
    .eq("id", keyRow.agent_id)
    .maybeSingle();
  if (agentLookup.error || !agentLookup.data) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "The agent bound to this key no longer exists." },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  const at = new Date().toISOString();
  const update = await admin.from("api_keys").update({ last_used_at: at }).eq("id", keyRow.id);
  if (update.error) {
    return NextResponse.json(
      { ok: false, code: "HEARTBEAT_WRITE_FAILED", error: "The liveness signal could not be recorded." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, agent: (agentLookup.data as { external_id: string }).external_id, at },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
